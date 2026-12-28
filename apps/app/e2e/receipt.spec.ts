import { expect, type Page } from "@playwright/test";
import { HASH } from "./bnb-wallet.ts";
import { openAndConnect, pay } from "./invoice.ts";
import { press, see, test, type World } from "./world.ts";
import { ALICE } from "./zcash-network.ts";

const ZATOSHI = 2_480_000n;

/** Pays the invoice, and returns the path of its receipt. */
async function getReceipt(page: Page, { wallet, oneClick, zcash }: World): Promise<string> {
  await openAndConnect(page);
  await pay(page);
  wallet.transfer = "succeeded";
  const originChainTxHashes = [{ hash: HASH }];
  oneClick.setStatus("SUCCESS", { amountOut: String(ZATOSHI), originChainTxHashes });
  zcash.mine(ALICE, ZATOSHI);
  const href = await page.getByRole("link", { name: "Open receipt" }).getAttribute("href");
  return href ?? "";
}

test("a stranger can check a receipt without a wallet", async ({ page, world }) => {
  const receipt = await getReceipt(page, world);
  await page.evaluate(() => {
    localStorage.clear();
  });
  world.wallet.names = [];
  await page.goto(receipt);
  await see(page, "This payment arrived.");
  await expect(page.getByRole("heading", { name: /: Confirmed$/ })).toHaveCount(3);
});

test("a receipt is not proof if one source disagrees", async ({ page, world }) => {
  const receipt = await getReceipt(page, world);
  world.wallet.transfer = "failed";
  await page.goto(receipt);
  await see(page, "This receipt doesn’t prove a payment.");
  await see(page, "This transaction failed, so it moved no USDT.");

  world.wallet.transfer = "succeeded";
  world.oneClick.setStatus("REFUNDED");
  await page.reload();
  await see(page, "1Click sent the USDT back instead of exchanging it");
  await see(page, "This receipt doesn’t prove a payment.");
});

test("no answer is neither a yes nor a no", async ({ page, world }) => {
  const receipt = await getReceipt(page, world);
  world.zcash.isUp = false;
  await page.goto(receipt);
  await see(page, "We couldn’t finish checking.");
  world.zcash.isUp = true;
  await press(page, "Try again");
  await see(page, "This payment arrived.");
});

test("a damaged receipt link is not checked", async ({ page, world }) => {
  const receipt = await getReceipt(page, world);
  await page.goto(receipt.slice(0, -30));
  await see(page, "This receipt link isn’t complete.");
});
