import { expect, type Page } from "@playwright/test";
import { encodeInvoice, type Invoice } from "../src/lib/invoice-link.ts";
import { press, see } from "./world.ts";
import { ALICE, now } from "./zcash-network.ts";

export const invoice: Invoice = {
  address: ALICE.orchardOnly,
  amount: "20",
  created: now() - 3600,
  from: "Ana Šimić",
  note: "Logo design, second half",
};
export const link = `/pay#${encodeInvoice(invoice)}`;

/** Opens the invoice, connects the wallet, and waits for the offer. */
export async function openAndConnect(page: Page): Promise<void> {
  await page.goto(link);
  await see(page, "No payment has arrived yet");
  await press(page, "Connect Test Wallet");
  await see(page, "You pay 20 USDT");
}

export async function pay(page: Page): Promise<void> {
  await press(page, "Pay 20 USDT");
  await see(page, "Waiting for your USDT to arrive");
}

/** The page must not offer a second payment while the first one may have gone out. */
export async function cannotPay(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: /^(?:Pay|Connect) / })).toHaveCount(0);
}
