import { expect } from "@playwright/test";
import { cannotPay, invoice, link, openAndConnect, pay } from "./invoice.ts";
import { USDT, usdtDeposit } from "./one-click.ts";
import { dontSee, press, see, test } from "./world.ts";
import { ALICE, now } from "./zcash-network.ts";

const ZATOSHI = 2_480_000n;

test.describe("the wallet", () => {
  test("has to be on BNB Chain, also at the last moment", async ({ page, world }) => {
    world.wallet.chain = "0x1";
    world.wallet.onSwitch = "decline";
    await page.goto(link);
    await press(page, "Connect Test Wallet");
    await see(page, "You declined the request");
    world.wallet.onSwitch = "accept";
    await press(page, "Connect Test Wallet");
    await see(page, "You pay 20 USDT");

    await world.wallet.changeChain(page, "0x1");
    await see(page, "on another network");
    await cannotPay(page);
    await press(page, "Check again");
    await see(page, "You pay 20 USDT");

    world.wallet.chain = "0x1"; // without telling the page
    await press(page, "Pay 20 USDT");
    await see(page, "on another network");
    expect(world.wallet.sent).toHaveLength(0);
  });

  test("needs enough USDT, and BNB for the fee", async ({ page, world }) => {
    world.wallet.usdt = (35n * USDT) / 10n;
    world.wallet.bnb = 10n ** 12n;
    await page.goto(link);
    await press(page, "Connect Test Wallet");
    await see(page, "This account has 3.5 USDT");
    await cannotPay(page);

    world.wallet.usdt = 20n * USDT;
    await press(page, "Check again");
    await press(page, "Pay 20 USDT");
    await see(page, "enough BNB");
    expect(world.wallet.sent).toHaveLength(0);
    world.wallet.bnb = 10n ** 18n;
    await pay(page);
    expect(world.oneClick.quotes).toHaveLength(1);
  });

  test("can't be on the sanctions list", async ({ page, world }) => {
    world.wallet.isSanctioned = true;
    await page.goto(link);
    await press(page, "Connect Test Wallet");
    await see(page, "sanctions list");
    await cannotPay(page);
    expect(world.oneClick.previews).toHaveLength(0);
  });

  test("can be changed for another one", async ({ page, world }) => {
    world.wallet.names = ["Test Wallet", "محفظة"];
    world.wallet.onConnect = "hang";
    await page.goto(link);
    await press(page, "Connect محفظة");
    await see(page, "Open your wallet and allow");
    world.wallet.onConnect = "accept";
    await press(page, "Connect Test Wallet");
    await press(page, "Use another wallet");
    await see(page, "Connect محفظة");
  });

  test("may fail or replace the transfer", async ({ page, world }) => {
    await openAndConnect(page);
    await pay(page);
    world.wallet.transfer = "failed";
    await see(page, "You pay 20 USDT");
    world.wallet.transfer = "pending";
    await pay(page);
    // The page has to know the transfer before it can notice that it is gone.
    const last = world.wallet.asked.length;
    await expect.poll(() => world.wallet.asked.slice(last)).toContain("eth_getTransactionByHash");
    world.wallet.transfer = "replaced";
    await see(page, "replaced or cancelled the transfer");
    await cannotPay(page);
  });
});

test.describe("1Click", () => {
  test("may refuse, or change the price", async ({ page, world }) => {
    world.oneClick.refusal = "recipient is not allowed";
    await page.goto(link);
    await press(page, "Connect Test Wallet");
    // The page can't even show a price.
    await see(page, "refuses to pay");
    world.oneClick.refusal = null;
    await press(page, "Check again");
    await see(page, "You pay 20 USDT");
    world.oneClick.bindingZatoshi = 2_300_000n;
    await press(page, "Pay 20 USDT");
    await see(page, "exchange rate just changed");
    await see(page, "0.023 ZEC");
    expect(world.wallet.sent).toHaveLength(0);
  });

  test("may be out of reach after the payment", async ({ page, world }) => {
    await openAndConnect(page);
    await pay(page);
    for (const answers of [null, "errors"] as const) {
      world.oneClick.answers = answers;
      await see(page, "We can’t reach 1Click right now");
      await cannotPay(page);
    }
    world.oneClick.answers = "all";
    world.oneClick.setStatus("PROCESSING");
    await see(page, "1Click is exchanging");
    await dontSee(page, "We can’t reach");
  });

  test("may take long, or fail", async ({ page, world }) => {
    await openAndConnect(page);
    await pay(page);
    world.oneClick.setStatus("PROCESSING");
    await world.skip(page, 40);
    await see(page, "longer than it should");
    world.oneClick.setStatus("FAILED");
    await see(page, "the exchange failed");
    await cannotPay(page);
  });
});

test("an unanswered request to the wallet blocks a new payment until its quote is over", async ({
  page,
  world,
}) => {
  await openAndConnect(page);
  world.wallet.onSend = "decline";
  await press(page, "Pay 20 USDT");
  await see(page, "You declined");
  await world.skip(page, 23); // too late for the first quote
  world.wallet.onSend = "fail";
  await press(page, "Pay 20 USDT");
  await see(page, "Your wallet may have sent");
  expect(world.oneClick.quotes).toHaveLength(2);

  await world.skip(page, 36);
  await cannotPay(page);
  await world.skip(page, 2);
  await see(page, "1Click received no USDT");
  await see(page, "You pay 20 USDT");

  // The money did move, only late.
  world.wallet.deposits.set(usdtDeposit(2).toLowerCase(), 20n * USDT);
  await press(page, "Pay 20 USDT");
  await see(page, "did arrive");
  await cannotPay(page);
  expect(world.wallet.sent).toHaveLength(0);
});

test.describe("an address with payouts", () => {
  test("is paid if a payout is newer than the invoice", async ({ page, world }) => {
    world.zcash.filed.push({ to: ALICE, zatoshi: ZATOSHI, time: now(), height: 3_690_000 });
    await page.goto(link);
    await see(page, "A payment for this invoice has arrived");
    await cannotPay(page);
    world.zcash.isUp = false;
    await page.reload();
    await see(page, "A payment for this invoice has arrived");
  });

  test("is only a warning if they are older", async ({ page, world }) => {
    const time = invoice.created - 86_400;
    world.zcash.filed.push({ to: ALICE, zatoshi: ZATOSHI, time, height: 3_690_000 });
    await page.goto(link);
    await see(page, "This address was used before");
    await expect(page.getByRole("button", { name: "Connect Test Wallet" })).toBeVisible();
  });

  test("is checked again right before paying", async ({ page, world }) => {
    await openAndConnect(page);
    world.zcash.mine(ALICE, ZATOSHI); // someone else paid in the meantime
    await press(page, "Pay 20 USDT");
    await see(page, "A payment for this invoice has arrived");
    expect([world.wallet.sent.length, world.oneClick.quotes.length]).toEqual([0, 0]);
  });
});

test("no payment without an answer from Zcash", async ({ page, world }) => {
  world.zcash.isUp = false;
  await page.goto(link);
  await see(page, "We can’t tell");
  await cannotPay(page);
  await dontSee(page, "No payment has arrived");
  world.zcash.isUp = true;
  await press(page, "Try again");
  await see(page, "No payment has arrived yet");
});

test("no payment in a browser that saves nothing", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get: () => {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
  });
  await page.goto(link);
  await see(page, "You can’t pay in this browser");
  await cannotPay(page);
});

test("a changed copy of the payment is noticed", async ({ page }) => {
  await openAndConnect(page);
  await pay(page);
  await page.evaluate(() => {
    for (const [key, value] of Object.entries(localStorage))
      localStorage.setItem(key, String(value).replace("730E", "731E"));
  });
  await page.reload();
  await see(page, "already saved a payment for this address");
  await cannotPay(page);
});
