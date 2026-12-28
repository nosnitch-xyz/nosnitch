import { expect, type Page } from "@playwright/test";
import { press, see, test } from "./world.ts";
import { ALICE, BOB, CAROL } from "./zcash-network.ts";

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
