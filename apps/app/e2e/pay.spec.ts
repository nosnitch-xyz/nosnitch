import { expect, type Page } from "@playwright/test";
import { ACCOUNT, HASH } from "./bnb-wallet.ts";
import { cannotPay, invoice, link, openAndConnect, pay } from "./invoice.ts";
import { USDT, usdtDeposit } from "./one-click.ts";
import { press, see, test, type World } from "./world.ts";
import { ALICE, FILE_END } from "./zcash-network.ts";

const ZATOSHI = 2_480_000n;

function finishSwap({ oneClick }: World): void {
  oneClick.setStatus("SUCCESS", {
    amountOut: String(ZATOSHI),
    originChainTxHashes: [{ hash: HASH }],
  });
}

test("a payment goes through, and its receipt proves it", async ({ page, world }) => {
  await openAndConnect(page);
  // Looking at the price reserves nothing.
  expect([world.oneClick.previews.length, world.oneClick.quotes.length]).toEqual([1, 0]);
  await pay(page);
  await cannotPay(page);

  const [transfer] = world.wallet.sent;
  const amount = (20n * USDT).toString(16).padStart(64, "0");
  const to = usdtDeposit(1).slice(2).toLowerCase().padStart(64, "0");
  expect(transfer?.data.toLowerCase()).toBe(`0xa9059cbb${to}${amount}`);
  expect(world.oneClick.quotes[0]?.recipient).toBe(invoice.address);
  expect(world.oneClick.quotes[0]?.refundTo.toLowerCase()).toBe(ACCOUNT);

  world.wallet.transfer = "succeeded";
  await see(page, "Your USDT has arrived at 1Click");
  world.oneClick.setStatus("PROCESSING");
  await see(page, "1Click is exchanging");
  finishSwap(world);
  await see(page, "1Click has sent the ZEC");
  await expect(page.getByRole("link", { name: "Open receipt" })).toHaveCount(0); // not paid yet

  const height = world.zcash.mine(ALICE, ZATOSHI);
  await see(page, `We found the payout in Zcash block`);
  expect(height).toBeGreaterThan(FILE_END);
  await page.getByRole("link", { name: "Open receipt" }).click();
  await see(page, "This payment arrived.");

  world.wallet.transfer = "pending"; // BNB Chain doesn't know the transfer
  await page.reload();
  await see(page, "doesn’t prove a payment");
});

test("a declined payment can be tried again with the same quote", async ({ page, world }) => {
  await openAndConnect(page);
  world.wallet.onSend = "decline";
  await press(page, "Pay 20 USDT");
  await see(page, "You declined");

  world.wallet.onSend = "accept";
  await pay(page);
  expect([world.oneClick.quotes.length, world.wallet.sent.length]).toEqual([1, 1]);
});

test("a closed tab doesn't lose the payment", async ({ page, context, world }) => {
  await openAndConnect(page);
  world.wallet.onSend = "hang";
  await press(page, "Pay 20 USDT");
  await see(page, "Confirm the transfer");
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(link);
  await see(reopened, "Your wallet may have sent");
  await cannotPay(reopened);
  world.oneClick.setStatus("KNOWN_DEPOSIT_TX");
  await see(reopened, "1Click is exchanging");
  finishSwap(world);
  await see(reopened, "1Click has sent the ZEC");
  world.zcash.mine(ALICE, ZATOSHI);
  await see(reopened, "We found the payout in Zcash block");
});

test("two tabs that pay at the same time send one transfer", async ({ page, context, world }) => {
  const other = await context.newPage();
  await openAndConnect(page);
  await openAndConnect(other);
  // A slow tab may already follow the other one's payment. Then its button is gone, as it should be.
  const tryToPay = (tab: Page) =>
    tab
      .getByRole("button", { name: "Pay 20 USDT" })
      .click({ timeout: 2000 })
      .catch(() => undefined);
  await Promise.all([tryToPay(page), tryToPay(other)]);
  await see(page, "Waiting for your USDT to arrive");
  await see(other, "Waiting for your USDT to arrive");
  expect([world.oneClick.quotes.length, world.wallet.sent.length]).toEqual([1, 1]);
});

test("a refund allows a new payment with a new quote", async ({ page, world }) => {
  await openAndConnect(page);
  await pay(page);
  world.oneClick.setStatus("INCOMPLETE_DEPOSIT", { depositedAmount: String(19n * USDT) });
  await see(page, "Too little USDT arrived");
  await cannotPay(page);
  world.oneClick.setStatus("REFUNDED", { refundedAmount: String(19n * USDT) });
  await see(page, "your USDT was sent back");

  world.oneClick.setStatus("PENDING_DEPOSIT");
  await press(page, "Start again");
  await see(page, "You pay 20 USDT");
  await pay(page);
  expect(world.oneClick.quotes).toHaveLength(2);
});

test("the keyboard is enough to pay", async ({ page, world }) => {
  await page.goto(link);
  await see(page, "No payment has arrived yet");
  const tabTo = async (name: string) => {
    const button = page.getByRole("button", { name });
    for (let presses = 0; presses < 12; presses++) {
      await page.keyboard.press("Tab");
      if (await button.evaluate((element) => element === document.activeElement)) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };
  await tabTo("Connect Test Wallet");
  await page.keyboard.press("Enter");
  await see(page, "You pay 20 USDT");
  await tabTo("Pay 20 USDT");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").first()).toContainText("Waiting for your USDT");
  expect(world.wallet.sent).toHaveLength(1);
});
