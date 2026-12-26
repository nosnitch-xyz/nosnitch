import { decodeInvoice, encodeInvoice, type Invoice } from "./invoice-link.ts";
import { readFields, writeFields } from "./link-fields.ts";

/** Everything in a receipt is a claim of whoever made the link, until the receipt page checks it. */
export interface Receipt {
  invoice: Invoice;
  /** The signed 1Click quote, as in `Quote.stored`. */
  quote: string;
  /** The BNB Chain transaction that sent the USDT. */
  transfer: string;
  /** The Zcash block of the payout. */
  height: number;
}

const INVOICE_FIELDS = 5;
const TRANSFER = /^0x[\da-f]{64}$/i;
const HEIGHT = /^[1-9]\d{6,7}$/;
const QUOTE = /^[!-~]+$/;

/** Reads the part of a receipt link after "#". Returns null unless every field is well-formed. */
export function decodeReceipt(fragment: string): Receipt | null {
  const fields = readFields(fragment);
  const invoice = decodeInvoice(writeFields(fields.slice(0, INVOICE_FIELDS)));
  const [transfer = "", height = "", ...quoteParts] = fields.slice(INVOICE_FIELDS);
  if (!invoice || !TRANSFER.test(transfer) || !HEIGHT.test(height)) return null;
  const quote = quoteParts.join(invoice.address);
  return QUOTE.test(quote) ? { invoice, quote, transfer, height: Number(height) } : null;
}

/** Writes a receipt as the part of its link after "#". Throws if the link could not be read back. */
export function encodeReceipt({ invoice, quote, transfer, height }: Receipt): string {
  const fragment = writeFields([
    ...readFields(encodeInvoice(invoice)),
    transfer,
    String(height),
    // The quote contains the invoice's address again. Leaving it out makes the link shorter.
    ...quote.split(invoice.address),
  ]);
  if (decodeReceipt(fragment)?.quote !== quote)
    throw new RangeError("The receipt has a field that is not valid");
  return fragment;
}
