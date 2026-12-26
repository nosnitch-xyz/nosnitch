import { parseAddress } from "@nosnitch/zcash";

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

const VERSION = "1";
const MAX_DATA_LENGTH = 4000;
const CHECKSUM_LENGTH = 4;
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

/** Says what is wrong with an amount of USDT, or returns null if it is fine. */
export function amountError(text: string): string | null {
  if (!AMOUNT.test(text)) return "Enter an amount with at most 2 decimals, like 1250.50.";
  if (Number(text) < MIN_USDT) return `The smallest invoice is ${String(MIN_USDT)} USDT.`;
  if (Number(text) > MAX_USDT)
    return `The largest invoice is ${MAX_USDT.toLocaleString("en")} USDT. Use several invoices for more.`;
  return null;
}

/** CRC-32. It finds damage, not fraud: anyone can make a valid link. */
function checksum(bytes: Uint8Array): Uint8Array {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const result = new Uint8Array(CHECKSUM_LENGTH);
  new DataView(result.buffer).setUint32(0, ~crc);
  return result;
}

// Base 36 has only letters and digits. Chat apps treat characters like "_", "-", and "." in a link
// as formatting, turn them into others, or leave them out at the end.
function toBase36(bytes: Uint8Array): string {
  return bytes.reduce((number, byte) => number * 256n + BigInt(byte), 0n).toString(36);
}

function fromBase36(text: string): Uint8Array {
  let number = 0n;
  for (const digit of text) number = number * 36n + BigInt(Number.parseInt(digit, 36));
  const bytes: number[] = [];
  for (; number > 0n; number /= 256n) bytes.push(Number(number % 256n));
  return Uint8Array.from(bytes.toReversed());
}

function readText(data: string): string | null {
  const bytes = fromBase36(data);
  const text = bytes.subarray(0, -CHECKSUM_LENGTH);
  const isIntact = checksum(text).every((byte, i) => byte === bytes[text.length + i]);
  try {
    return isIntact ? new TextDecoder("utf-8", { fatal: true }).decode(text) : null;
  } catch {
    // The decoder throws on bytes that are not UTF-8.
    return null;
  }
}

/** Reads the part of an invoice link after "#". Returns null unless every field is valid. */
export function decodeInvoice(fragment: string): Invoice | null {
  // Stops at the first other character, because clients add punctuation or tracking to a link.
  const [data = ""] = /^[\da-z]+/i.exec(fragment.replace(/^#/, "")) ?? [];
  if (!data.startsWith(VERSION) || data.length > MAX_DATA_LENGTH) return null;

  const fields = readText(data.slice(VERSION.length))?.split("\n") ?? [];
  const [created = "", address = "", amount = "", from = "", note = ""] = fields;
  const isValid =
    fields.length === 5 &&
    TIMESTAMP.test(created) &&
    addressError(address) === null &&
    amountError(amount) === null &&
    from.length <= MAX_FROM_LENGTH &&
    note.length <= MAX_NOTE_LENGTH &&
    [from, note].every((text) => text === removeHidden(text));
  return isValid ? { address, amount, created: Number(created), from, note } : null;
}

/** Writes an invoice as the part of its link after "#". Throws if the link could not be read back. */
export function encodeInvoice(invoice: Invoice): string {
  const { address, amount, created, from, note } = invoice;
  const text = new TextEncoder().encode([created, address, amount, from, note].join("\n"));
  const fragment = VERSION + toBase36(Uint8Array.of(...text, ...checksum(text)));
  if (!decodeInvoice(fragment)) throw new RangeError("The invoice has a field that is not valid");
  return fragment;
}
