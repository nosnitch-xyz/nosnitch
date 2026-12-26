import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { parseUsdt } from "../lib/bnb-chain/index.ts";
import { encodeInvoice, type Invoice } from "../lib/invoice-link.ts";
import type { Quote } from "../lib/one-click/index.ts";
import { PaymentError } from "./problem.ts";
import type { Services } from "./services.ts";

/** What this browser keeps about a payment, so that it can go on after a reload. */
export interface SavedPayment {
  quote: Quote;
  /** Do not send after this time, in milliseconds since 1970 on this device's clock. */
  sendBefore: number;
  /** The last Zcash block that was searched before paying. The payout is in a later one. */
  searchedTo: number;
  /** Set before the wallet opens. Only a clear answer that nothing was sent takes it back. */
  mayBeSent: boolean;
  /** The BNB Chain transaction, if the wallet told us. */
  hash: string | null;
}

// 1Click starts the refund about 8 minutes after `sendBefore`, and does not swap what comes later.
// The rest is time for 1Click to notice a deposit from the last moment.
const GRACE_MS = 15 * 60_000;

/** From this time on, a payment without a deposit cannot reach the invoice any more. */
export function windowEnd({ sendBefore }: SavedPayment): number {
  return sendBefore + GRACE_MS;
}

/** Says whether a quote was not used yet, and can still be paid from this account. */
export function canStillSend(saved: SavedPayment, account: string): boolean {
  return !saved.mayBeSent && saved.quote.refundTo === account && Date.now() < saved.sendBefore;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** The saved payment of one invoice. */
export class SavedPayments {
  /** Tells the payments of different invoices apart, without storing the name or the note. */
  readonly key: string;
  readonly #invoice: Invoice;
  readonly #services: Services;
  #last: SavedPayment | null = null;

  constructor(invoice: Invoice, services: Services) {
    this.key = `nosnitch-payment-${bytesToHex(sha256(utf8ToBytes(encodeInvoice(invoice))))}`;
    this.#invoice = invoice;
    this.#services = services;
  }

  /** Says whether this browser keeps what we write. */
  isWorking(): boolean {
    try {
      this.#write(`${this.key}-test`, "1");
      this.#services.storage().removeItem(`${this.key}-test`);
      return true;
    } catch {
      return false;
    }
  }

  /** Checks 1Click's signature again on every read, and that the quote pays this invoice. */
  load(): SavedPayment | "unreadable" | null {
    let text: string | null;
    try {
      text = this.#services.storage().getItem(this.key);
    } catch {
      text = null; // Storage is blocked, so nothing was ever saved.
    }
    if (text !== null) this.#last = this.#read(text);
    // Clearing the browser's data in the middle of a payment must not bring back the pay button.
    const remembered = this.#last?.mayBeSent ? this.#last : null;
    return text === null ? remembered : (this.#last ?? "unreadable");
  }

  save(payment: SavedPayment): void {
    this.#write(this.key, JSON.stringify({ ...payment, quote: payment.quote.stored }));
    this.#last = payment;
  }

  remove(): void {
    this.#services.storage().removeItem(this.key);
    this.#last = null;
  }

  #write(key: string, text: string): void {
    try {
      const storage = this.#services.storage();
      storage.setItem(key, text);
      if (storage.getItem(key) === text) return;
    } catch {
      // Storage is blocked or full.
    }
    throw new PaymentError("not-saved");
  }

  #read(text: string): SavedPayment | null {
    let saved: unknown;
    try {
      saved = JSON.parse(text);
    } catch {
      return null;
    }
    if (!isRecord(saved) || typeof saved.quote !== "string") return null;
    const { sendBefore, searchedTo, mayBeSent, hash } = saved;
    const quote = this.#services.openQuote(saved.quote);
    const { address, amount } = this.#invoice;
    const isForInvoice =
      quote?.from === "USDT" && quote.recipient === address && quote.amount === parseUsdt(amount);
    if (
      !isForInvoice ||
      typeof sendBefore !== "number" ||
      typeof searchedTo !== "number" ||
      typeof mayBeSent !== "boolean" ||
      (hash !== null && typeof hash !== "string")
    )
      return null;
    return { quote, sendBefore, searchedTo, mayBeSent, hash };
  }
}
