import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

const KEY = "used-addresses";

/** Part of a hash, so that the list does not show the addresses themselves. */
const markOf = (orchard: Uint8Array) => bytesToHex(sha256(orchard)).slice(0, 16);

function readMarks(): string[] {
  try {
    return localStorage.getItem(KEY)?.split(" ") ?? [];
  } catch {
    return []; // The browser blocks storage.
  }
}

/** Says whether this browser already used an address for an invoice or as a refund address. */
export function wasAddressUsed(orchard: Uint8Array): boolean {
  return readMarks().includes(markOf(orchard));
}

/** Remembers an address before it has a payout, because until then no public list shows it. */
export function rememberAddress(orchard: Uint8Array): void {
  if (wasAddressUsed(orchard)) return;
  try {
    localStorage.setItem(KEY, [...readMarks(), markOf(orchard)].join(" "));
  } catch {
    // Without storage only a warning is lost.
  }
}
