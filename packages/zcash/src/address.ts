import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes } from "@noble/hashes/utils.js";
import { bech32, bech32m, createBase58check } from "@scure/base";
import { ByteReader } from "./byte-reader.ts";
import { jumble, unjumble } from "./f4jumble.ts";
import { decodePoint } from "./pallas.ts";

/** `orchard` is the 43-byte receiver that bridge payouts go to, or null if there is none. */
export type Address = { kind: "transparent" } | { kind: "shielded"; orchard: Uint8Array | null };

const TRANSPARENT_PREFIXES = new Set([0x1cb8, 0x1cbd]);
const TRANSPARENT_LENGTH = 22;
const SAPLING_LENGTH = 43;
const DIVERSIFIER_LENGTH = 11;

// Unified addresses, https://zips.z.cash/zip-0316. This is revision 0, which starts with "u1" and is
// what wallets use. Revision 2, "zu1" and "tu1", is a draft and not supported.
const [P2PKH, P2SH, SAPLING, ORCHARD] = [0, 1, 2, 3];
const RECEIVER_LENGTHS = [20, 20, SAPLING_LENGTH, 43];
/** The prefix "u", filled up with zeros. */
const PADDING = Uint8Array.of(0x75, ...new Uint8Array(15));

const base58check = createBase58check(sha256);

function parseTransparent(text: string): Address | null {
  const bytes = base58check.decode(text);
  const prefix = new DataView(bytes.buffer, bytes.byteOffset).getUint16(0);
  const valid = bytes.length === TRANSPARENT_LENGTH && TRANSPARENT_PREFIXES.has(prefix);
  return valid ? { kind: "transparent" } : null;
}

function parseSapling(text: string): Address | null {
  const { prefix, bytes } = bech32.decodeToBytes(text);
  const valid = prefix === "zs" && bytes.length === SAPLING_LENGTH;
  return valid ? { kind: "shielded", orchard: null } : null;
}

/** Items like an expiry date, which nobody may ignore. Revision 0 forbids them. */
function isCritical(typecode: number): boolean {
  return typecode >= 0xe0 && typecode <= 0xfc;
}

function parseUnified(text: string): Address | null {
  const { prefix, bytes } = bech32m.decodeToBytes(text, false);
  const message = unjumble(bytes);
  const padding = message.subarray(-PADDING.length);
  if (prefix !== "u" || !padding.every((byte, i) => byte === PADDING[i])) return null;

  const reader = new ByteReader(message.subarray(0, -PADDING.length));
  const items = new Map<number, Uint8Array>();
  let previous = -1;
  while (!reader.done) {
    const typecode = reader.compactSize();
    const item = reader.take(reader.compactSize());
    const hasRightLength = item.length === (RECEIVER_LENGTHS[typecode] ?? item.length);
    if (typecode <= previous || isCritical(typecode) || !hasRightLength) return null;
    items.set(typecode, item);
    previous = typecode;
  }
  const orchard = items.get(ORCHARD) ?? null;
  const isShielded = orchard !== null || items.has(SAPLING);
  if (!isShielded || (items.has(P2PKH) && items.has(P2SH))) return null;
  // Throws if the receiver is not a real one.
  if (orchard) decodePoint(orchard.subarray(DIVERSIFIER_LENGTH));
  return { kind: "shielded", orchard };
}

function parserFor(text: string) {
  if (text.startsWith("u1")) return parseUnified;
  if (text.startsWith("zs1")) return parseSapling;
  return parseTransparent;
}

/** Decodes a Zcash mainnet address. Returns null for anything else, including a typo. */
export function parseAddress(text: string): Address | null {
  const address = text.trim();
  try {
    return parserFor(address)(address);
  } catch {
    // The decoders throw on a bad character, checksum or length.
    return null;
  }
}

/** Writes the unified address that holds this Orchard receiver and nothing else. */
export function orchardAddress(orchard: Uint8Array): string {
  const message = concatBytes(Uint8Array.of(ORCHARD, orchard.length), orchard, PADDING);
  return bech32m.encode("u", bech32m.toWords(jumble(message)), false);
}
