import { orchardAddress, parseAddress } from "@nosnitch/zcash";
import { readFields, writeFields } from "./link-fields.ts";

/**
 * Everything in an invoice comes from its link, and anyone can make a link with any name in it.
 * Show `from` and `note` inside a <bdi> element, so right-to-left text cannot reorder what is next to them.
 */
export interface Invoice {
  /** The ZEC address to pay. It always has an Orchard receiver. */
  address: string;
  /** USDT as a decimal string with at most 2 decimals, like "1250.50". */
  amount: string;
  /** Seconds since 1970, from the clock of whoever made the invoice. Older payouts are not for it. */
  created: number;
  /** Who gets paid, or "". */
  from: string;
  /** What it is for, or "". */
  note: string;
}

/** A payout costs a fixed fee, about 0.26 USDT in December 2026, which weighs too much below this. */
export const MIN_USDT = 20;
/** In December 2026, 1Click quoted 500,000 USDT at its usual rate but had no offer for 1,000,000. */
export const MAX_USDT = 100_000;
export const MAX_FROM_LENGTH = 60;
export const MAX_NOTE_LENGTH = 140;

/** Block times are estimates, and the invoice's time comes from the clock of whoever made it. */
const CLOCK_MARGIN_S = 15 * 60;

const AMOUNT = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;
const TIMESTAMP = /^[1-9]\d{9}$/;
// Control, formatting, and bidirectional characters, which can make a text look like another one.
// Two joiners stay, because emoji and Persian need them.
const HIDDEN = /(?![\u200c\u200d])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;

/** Removes the characters that an invoice must not contain. */
export function removeHidden(text: string): string {
  return text.replace(HIDDEN, "");
}

/** Says why an invoice cannot be paid to this address, or returns null if it can. */
export function addressError(text: string): string | null {
  if (!text) return "Enter the address where you want to receive ZEC.";
  const address = parseAddress(text);
  if (!address || text !== text.trim())
    return "This isn’t a valid Zcash address. Check that you copied all of it.";
  if (address.kind === "transparent")
    return "This is a transparent address: everything it receives and sends is public. Use a shielded address.";
  // 1Click refuses Sapling addresses. It does quote for a unified address without an Orchard
  // receiver, but does not say which of the other receivers it would pay.
  if (!address.orchard)
    return "This address has no Orchard part, so it can’t be paid privately. Use a new shielded address from an up-to-date wallet.";
  return null;
}

/** Our page writes only such addresses. In a longer one, 1Click could pay a part that we do not check. */
function isOrchardOnly(text: string): boolean {
  const address = parseAddress(text);
  return (
    address?.kind === "shielded" && !!address.orchard && text === orchardAddress(address.orchard)
  );
}

/** Says what is wrong with an amount of USDT, or returns null if it is fine. */
export function amountError(text: string): string | null {
  if (!AMOUNT.test(text)) return "Enter an amount with at most 2 decimals, like 1250.50.";
  if (Number(text) < MIN_USDT) return `The smallest invoice is ${String(MIN_USDT)} USDT.`;
  if (Number(text) > MAX_USDT)
    return `The largest invoice is ${MAX_USDT.toLocaleString("en")} USDT. Use several invoices for more.`;
  return null;
}

/** Reads the part of an invoice link after "#". Returns null unless every field is valid. */
export function decodeInvoice(fragment: string): Invoice | null {
  const fields = readFields(fragment);
  const [created = "", address = "", amount = "", from = "", note = ""] = fields;
  const isValid =
    fields.length === 5 &&
    TIMESTAMP.test(created) &&
    isOrchardOnly(address) &&
    amountError(amount) === null &&
    from.length <= MAX_FROM_LENGTH &&
    note.length <= MAX_NOTE_LENGTH &&
    [from, note].every((text) => text === removeHidden(text));
  return isValid ? { address, amount, created: Number(created), from, note } : null;
}

/** Writes an invoice as the part of its link after "#". Throws if the link could not be read back. */
export function encodeInvoice(invoice: Invoice): string {
  const { address, amount, created, from, note } = invoice;
  const fragment = writeFields([String(created), address, amount, from, note]);
  if (!decodeInvoice(fragment)) throw new RangeError("The invoice has a field that is not valid");
  return fragment;
}

/** An older payout to the address, in seconds since 1970, does not pay the invoice. Any newer one does. */
export function earliestPayment({ created }: Invoice): number {
  return created - CLOCK_MARGIN_S;
}
