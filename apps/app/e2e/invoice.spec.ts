import { ownsReceiver, parseAddress, parseViewingKey } from "@nosnitch/zcash";
import { expect, type Page } from "@playwright/test";
import { invoice, link } from "./invoice.ts";
import { NoirWallet } from "./noir-wallet.ts";
import { dontSee, press, see, test } from "./world.ts";
import { ALICE, ALICE_KEY, BOB, CAROL } from "./zcash-network.ts";

const address = (page: Page) => page.getByLabel("Your new ZEC address");
const list = (page: Page) => page.locator("#your-invoices");
const rows = (page: Page) => list(page).getByRole("listitem");

function orchardOf(text: string): Uint8Array {
  const parsed = parseAddress(text);
  if (parsed?.kind !== "shielded" || !parsed.orchard)
    throw new Error(`No Orchard address: ${text}`);
  return parsed.orchard;
}

async function create(page: Page, to: string, note: string): Promise<void> {
  await address(page).fill(to);
  await page.getByLabel("Amount in USDT").fill("20");
  await page.getByLabel("What it is for").fill(note);
  await press(page, "Create link");
  await expect(rows(page).filter({ hasText: note })).toBeVisible();
}

test("the person who gets paid sees the ZEC arrive", async ({ page, context, world }) => {
  await page.goto("/invoice");
  await dontSee(page, "Your invoices");
  await create(page, ALICE.full, "Logo design");
  await create(page, BOB.full, "Website");
  await see(page, "ZEC arrived for 0 of 2");
  await dontSee(page, "turn some of it into USDT");

  world.zcash.mine(ALICE, 2_480_000n);
  await press(page, "Check again");
  await see(page, "ZEC arrived for 1 of 2, 0.0248 ZEC in total");
  await expect(rows(page).filter({ hasText: "Logo design" })).toContainText("0.0248 ZEC arrived");
  await expect(rows(page).filter({ hasText: "Website" })).toContainText("Nothing yet");
  const cashOut = page.getByRole("link", { name: "turn some of it into USDT" });
  await expect(cashOut).toHaveAttribute("href", "/cash-out");

  const other = await context.newPage();
  await other.goto("/invoice");
  await expect(rows(other)).toHaveCount(2);
  const website = rows(page).filter({ hasText: "Website" });
  await website.getByRole("button", { name: "Remove" }).dblclick(); // changes nothing
  await expect(rows(page)).toHaveCount(2);
  await website.getByRole("button", { name: "Remove" }).click();
  await website.getByRole("button", { name: "Yes, remove" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(list(page)).toBeFocused();
  await expect(rows(other)).toHaveCount(1);
});

test("NoirWallet gives every invoice a new address", async ({ page, context, world }) => {
  const noirWallet = new NoirWallet();
  await noirWallet.install(context);
  const key = parseViewingKey(ALICE_KEY);
  await page.goto("/invoice");
  noirWallet.declineViewingKey();
  await press(page, "New address from NoirWallet");
  await see(page, "You declined the request in your wallet");
  await expect(address(page)).toHaveValue("");

  const made: string[] = [];
  for (const note of ["Logo design", "Website"]) {
    await press(page, "New address from NoirWallet");
    await expect(address(page)).not.toHaveValue(made.at(-1) ?? "");
    made.push(await address(page).inputValue());
    await see(page, "This address isn’t in any bridge payout we read");
    await create(page, made.at(-1) ?? "", note);
  }
  expect(new Set(made).size).toBe(2);
  const receivers = made.map((text) => orchardOf(text));
  expect(receivers.map((receiver) => key && ownsReceiver(key, receiver))).toEqual([true, true]);

  const [first] = receivers;
  if (first) world.zcash.mine({ ...ALICE, receiver: first }, 2_480_000n);
  await press(page, "Check again");
  await expect(rows(page).filter({ hasText: "Logo design" })).toContainText("0.0248 ZEC arrived");
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/uview1|uivk1/);
});

test("an address with payouts needs a second thought", async ({ page }) => {
  await page.goto("/invoice");
  await address(page).fill(CAROL.full);
  await expect(page.getByRole("button", { name: "Create link anyway" })).toBeVisible();
});

test("an invoice that wasn't saved says so", async ({ page }) => {
  await page.goto("/invoice");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await address(page).fill(ALICE.full);
  await page.getByLabel("Amount in USDT").fill("20");
  await press(page, "Create link");
  await see(page, "your browser didn’t save it, so keep a copy");
});

test.describe("without a wallet", () => {
  test.beforeEach(({ world }) => {
    world.wallet.names = [];
  });

  test("a computer gets no links to apps", async ({ page }) => {
    await page.goto(link);
    await see(page, "We found no wallet in this browser");
    await expect(page.locator("ol a")).toHaveCount(0);
  });

  test.describe("on a phone", () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

    test("the links to wallet apps don't contain the invoice", async ({ page }) => {
      await page.goto(link);
      await see(page, "open this invoice inside your wallet app");
      const apps = await page.locator("ol a").all();
      expect(apps).toHaveLength(4);
      const secret = link.slice("/pay#".length, "/pay#".length + 20);
      for (const app of apps) {
        expect(await app.getAttribute("href")).not.toContain(secret);
        expect((await app.boundingBox())?.height).toBeGreaterThanOrEqual(44); // a finger
      }
    });
  });

  test("a pasted link opens the invoice", async ({ page }) => {
    await page.goto("/pay");
    await see(page, "Paste your invoice link");
    const field = page.getByLabel("Invoice link");
    for (const wrong of ["", "https://example.com", link.slice(0, -3)]) {
      await field.fill(wrong);
      await press(page, "Open invoice");
      await see(page, "This isn’t a complete invoice link");
      await expect(field).toBeFocused();
    }
    await field.fill(`Hi! Here it is: https://app.nosnitch.xyz${link}. Thanks`);
    await press(page, "Open invoice");
    await see(page, `Invoice for ${invoice.amount} USDT`);
    await page.goBack();
    await see(page, "Paste your invoice link");
  });

  test("a damaged link is not opened", async ({ page }) => {
    await page.goto(link.slice(0, -3));
    await see(page, "This invoice link doesn’t work");
  });
});
