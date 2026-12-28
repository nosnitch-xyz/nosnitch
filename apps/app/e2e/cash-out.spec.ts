import { expect, type Page } from "@playwright/test";
import { NoirWallet } from "./noir-wallet.ts";
import { USDT, ZEC_DEPOSIT } from "./one-click.ts";
import { test as base, dontSee, press, see } from "./world.ts";
import { ALICE, BOB, CAROL } from "./zcash-network.ts";

const RECIPIENT = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const HASH = `0x${"cd".repeat(32)}`;

const test = base.extend<{ noir: NoirWallet }>({
  noir: async ({ context }, use) => {
    const noir = new NoirWallet();
    await noir.install(context);
    await use(noir);
  },
});

const amount = (page: Page) => page.getByLabel("Amount in ZEC", { exact: true });
const recipient = (page: Page) => page.getByLabel("BNB Chain address for the USDT");
const refund = (page: Page) => page.getByLabel("ZEC refund address");

async function fillIn(page: Page): Promise<void> {
  await page.goto("/cash-out");
  await amount(page).fill("0.5");
  await recipient(page).fill(RECIPIENT);
  await refund(page).fill(BOB.full);
}

/** Gets a deposit address, which the page then shows. */
async function start(page: Page): Promise<void> {
  await fillIn(page);
  await press(page, "See the price");
  await press(page, "Get deposit address");
  await see(page, "Send exactly 0.5 ZEC before");
}

/** Changes the cash-out that the browser saved, and loads the page again. */
async function changeSaved(page: Page, from: RegExp, to: string): Promise<void> {
  await page.evaluate(
    ({ source, replacement }) => {
      const saved = localStorage.getItem("cash-out") ?? "";
      localStorage.setItem("cash-out", saved.replace(new RegExp(source), replacement));
    },
    { source: from.source, replacement: to },
  );
  await page.reload();
}

test("NoirWallet pays, and the USDT arrives", async ({ page, world, noir }) => {
  await page.goto("/cash-out");
  await press(page, "Use my NoirWallet address");
  await expect(refund(page)).toHaveValue(ALICE.full);
  await amount(page).fill("0.5");
  await recipient(page).fill(RECIPIENT);
  await press(page, "See the price");
  await see(page, "About 402 USDT for 0.5 ZEC");
  expect(world.oneClick.quotes).toHaveLength(0);
  await press(page, "Get deposit address");
  await see(page, "Send exactly 0.5 ZEC before");
  // Only one part of the address becomes public.
  expect(world.oneClick.quotes[0]?.refundTo).toBe(ALICE.orchardOnly);

  await press(page, "Pay with NoirWallet");
  await see(page, "Confirm the payment in NoirWallet");
  await dontSee(page, "Exact amount"); // no second way to pay in the meantime
  noir.confirm();
  await see(page, "NoirWallet sent your ZEC");
  expect(noir.payments).toEqual([{ to: ZEC_DEPOSIT, amount: "0.5", fundingSource: "shielded" }]);

  world.oneClick.setStatus("KNOWN_DEPOSIT_TX");
  await see(page, "1Click sees your ZEC");
  world.oneClick.setStatus("PROCESSING");
  await see(page, "is swapping your ZEC");
  world.oneClick.setStatus("SUCCESS", {
    amountOut: String(402n * USDT),
    destinationChainTxHashes: [{ hash: HASH }],
  });
  await see(page, "1Click paid out 402 USDT");
  await expect(page.locator(`a[href$="${HASH}"]`)).toBeVisible();
  await press(page, "Start a new cash-out");
  await expect(amount(page)).toBeVisible();
});

test("a payment that was declined can be tried again", async ({ page, noir }) => {
  noir.declineConnection();
  await start(page);
  await press(page, "Pay with NoirWallet");
  await see(page, "You declined the request");
  await press(page, "Pay with NoirWallet");
  await see(page, "Confirm the payment in NoirWallet");
  noir.decline();
  await see(page, "Nothing was sent");
  await expect(page.getByRole("button", { name: "Pay with NoirWallet" })).toBeEnabled();
});

test("a reload while the wallet is open doesn't offer to pay again", async ({
  page,
  world,
  noir,
}) => {
  await start(page);
  await press(page, "Pay with NoirWallet");
  await see(page, "Confirm the payment in NoirWallet");
  world.oneClick.answers = null;
  await page.reload();
  await see(page, "We can’t reach 1Click right now");
  await dontSee(page, ZEC_DEPOSIT);

  world.oneClick.answers = "all";
  await see(page, "Did NoirWallet send your ZEC?");
  await press(page, "NoirWallet didn’t send it");
  await see(page, "Send exactly 0.5 ZEC before");
  expect(noir.payments).toHaveLength(1);
});

test("no answer from the wallet is not a no", async ({ page, world, noir }) => {
  await start(page);
  await press(page, "Pay with NoirWallet");
  await see(page, "Confirm the payment in NoirWallet");
  noir.timeOut();
  await see(page, "Did NoirWallet send your ZEC?");
  world.oneClick.setStatus("PROCESSING");
  await see(page, "is swapping your ZEC");
});

test("another tab sees the payment", async ({ page, context, noir }) => {
  await start(page);
  const other = await context.newPage();
  await other.goto("/cash-out");
  await see(other, "Send exactly 0.5 ZEC before");
  await press(page, "Pay with NoirWallet");
  await see(other, "Did NoirWallet send your ZEC?");
  noir.confirm();
  await see(other, "NoirWallet sent your ZEC");
});

test("any Zcash wallet can pay, and too little ZEC comes back", async ({ page, world }) => {
  await start(page);
  await see(page, "NoirWallet isn’t in this browser");
  await expect(page.getByLabel("Deposit address", { exact: true })).toHaveValue(ZEC_DEPOSIT);
  await expect(page.getByLabel("Exact amount in ZEC", { exact: true })).toHaveValue("0.5");
  await expect(page.getByRole("img", { name: "QR code" })).toBeVisible();

  world.oneClick.setStatus("INCOMPLETE_DEPOSIT", { depositedAmount: "40000000" });
  await see(page, "Too little ZEC arrived");
  await dontSee(page, "start over");
  world.oneClick.setStatus("REFUNDED", { refundedAmount: "39968000" });
  await see(page, "your ZEC came back");
  await see(page, "0.39968 ZEC");
});

test("the deposit address goes away when it is too late", async ({ page, world }) => {
  await start(page);
  const soon = String(Date.now() + 2500);
  await changeSaved(page, /^no \d+/, `no ${soon}`);
  await see(page, "Send exactly 0.5 ZEC before");
  await see(page, "Time is up. Don’t send any more ZEC");
  await expect(page.getByLabel("Exact amount in ZEC", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("img", { name: "QR code" })).toHaveCount(0);
  // ZEC that is already on its way still counts.
  world.oneClick.setStatus("PROCESSING");
  await see(page, "is swapping your ZEC");
});

test("a request in the wallet can be too late as well", async ({ page, noir }) => {
  await start(page);
  await changeSaved(page, /^no \d+/, `no ${String(Date.now() + 2500)}`);
  await press(page, "Pay with NoirWallet");
  await see(page, "Don’t confirm in NoirWallet any more");
  expect(noir.payments).toHaveLength(1);
});

test("a failed swap says so, and an unknown one can be left", async ({ page, world }) => {
  await start(page);
  world.oneClick.setStatus("FAILED");
  await see(page, "reports that this swap failed");
  world.oneClick.setStatus("NOT_FOUND");
  await page.reload();
  await see(page, "doesn’t know this deposit address");
  await press(page, "I sent no ZEC, start over");
  await expect(amount(page)).toBeVisible();
});

test("a changed copy of the cash-out is not trusted", async ({ page }) => {
  await start(page);
  await changeSaved(page, /~1~/, "~2~");
  await see(page, "read the cash-out saved in this browser");
  await dontSee(page, "Send exactly");
  await press(page, "Forget it and start a new cash-out");
  await expect(amount(page)).toBeVisible();
});

test("the form explains what is wrong", async ({ page, world }) => {
  await page.goto("/cash-out");
  await press(page, "See the price");
  await expect(amount(page)).toBeFocused();
  await recipient(page).fill(RECIPIENT.replace("BeA", "Bea"));
  await see(page, "typo");
  await refund(page).fill("t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua");
  await see(page, "This is a transparent address");
  await refund(page).fill(CAROL.full);
  await see(page, "already has"); // public payouts

  world.oneClick.refusal = "Amount is too low for bridge, try at least 87000";
  await fillIn(page);
  await press(page, "See the price");
  await see(page, "Send at least 0.00087 ZEC");
  world.oneClick.refusal = null;
  world.oneClick.answers = null;
  await press(page, "See the price");
  await see(page, "We can’t reach 1Click");
});

test("no deposit address without a saved copy", async ({ page }) => {
  await fillIn(page);
  await press(page, "See the price");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await press(page, "Get deposit address");
  await see(page, "Your browser didn’t save this cash-out");
  await dontSee(page, ZEC_DEPOSIT);
});

test("the form warns about an amount that points to an invoice", async ({ page, world }) => {
  await page.goto("/invoice");
  await page.getByLabel("Your new ZEC address").fill(ALICE.full);
  await page.getByLabel("Amount in USDT").fill("20");
  await page.getByLabel("What it is for").fill("Logo design");
  await press(page, "Create link");
  world.zcash.mine(ALICE, 2_480_000n);

  await page.goto("/cash-out");
  await amount(page).fill("0.0247"); // a little less, for the fee of the wallet
  await see(page, "This looks like your invoice “Logo design”");
  await see(page, "no other public payout had about this size, so anyone could connect the two");
  await amount(page).fill("0.3");
  await see(page, "One public payout in the last 7 days had about this size");
  await amount(page).fill("0.7");
  await see(page, "the amount points to none of them");
  await dontSee(page, "This looks like your invoice");
});

test("the form never calls an amount safe without the newest payouts", async ({ page, world }) => {
  world.zcash.isUp = false;
  await page.goto("/cash-out");
  await amount(page).fill("0.7");
  await see(page, "We couldn’t compare this amount with the newest payouts");
  await dontSee(page, "points to none of them");
});
