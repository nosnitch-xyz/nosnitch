import { expect, type Page } from "@playwright/test";
import { NoirWallet } from "./noir-wallet.ts";
import { press, see, test } from "./world.ts";
import { ALICE, ALICE_KEY, BOB, CAROL, CAROL_2, CAROL_KEY } from "./zcash-network.ts";

const address = (page: Page) => page.getByLabel("Your Zcash address");

test("Snitch Check finds the public payouts to an address", async ({ page, world }) => {
  world.zcash.mine(BOB, 12_000_000n); // newer than the history file
  await page.goto("/");
  await address(page).fill(CAROL.full);
  await see(page, "2 payouts to this address are public");
  await see(page, "1.8 ZEC"); // together
  await address(page).fill(BOB.full);
  await see(page, "One payout to this address is public");
  await see(page, "0.12 ZEC");
  await address(page).fill(ALICE.full);
  await see(page, "No public payouts to this address");
});

test("Snitch Check says what it can't check", async ({ page }) => {
  await page.goto("/");
  await address(page).fill(ALICE.full.slice(0, -1));
  await see(page, "This isn’t a valid Zcash address");
  await address(page).fill("t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua");
  await see(page, "This is a transparent address");
});

test("Snitch Check never calls an address clean without the past payouts", async ({ page }) => {
  await page.route("**/payouts.bin", (route) => route.abort());
  await page.goto("/");
  await address(page).fill(ALICE.full);
  await see(page, "We couldn’t load the past payouts");
  await expect(page.getByText("No public payouts")).toHaveCount(0);
  await page.unroute("**/payouts.bin");
  await press(page, "Try again");
  await see(page, "No public payouts to this address");
});

test("a viewing key checks all addresses of a wallet", async ({ page, world }) => {
  world.zcash.mine(CAROL_2, 5_000_000n); // newer than the history file
  world.zcash.mine(BOB, 7_000_000n);
  await page.goto("/");
  await address(page).fill(CAROL_KEY);
  await see(page, "3 payouts to this wallet are public");
  await see(page, "They went to 2 addresses and add up to 1.85 ZEC. 2 of them share an address");
  await expect(page.getByRole("listitem").first()).toContainText("0.05 ZEC to address 2");
  await address(page).fill(ALICE_KEY);
  await see(page, "No public payouts to this wallet");
  await address(page).fill(CAROL_KEY.slice(0, -1));
  await see(page, "This isn’t a valid Zcash address or viewing key");
});

test("NoirWallet checks the whole wallet, and the key is kept nowhere", async ({
  page,
  context,
  world,
}) => {
  const noirWallet = new NoirWallet();
  await noirWallet.install(context);
  world.zcash.mine(ALICE, 12_000_000n);
  noirWallet.declineViewingKey();
  await page.goto("/");
  await press(page, "Check my whole NoirWallet");
  await see(page, "You declined the request in your wallet");
  await press(page, "Check my whole NoirWallet");
  await see(page, "One payout to this wallet is public");

  await expect(address(page)).toHaveValue("");
  const saved = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(saved).toBe("[{},{}]");
  await address(page).fill(BOB.full);
  await see(page, "No public payouts to this address");
});
