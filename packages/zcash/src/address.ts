import { sha256 } from "@noble/hashes/sha2.js";
import { bech32, createBase58check } from "@scure/base";
import { decodePoint } from "./pallas.ts";
import { decodeUnified, encodeUnified } from "./unified.ts";

/** `orchard` is the 43-byte receiver that bridge payouts go to, or null if there is none. */
export type Address = { kind: "transparent" } | { kind: "shielded"; orchard: Uint8Array | null };

const TRANSPARENT_PREFIXES = new Set([0x1cb8, 0x1cbd]);
const TRANSPARENT_LENGTH = 22;
const SAPLING_LENGTH = 43;
const DIVERSIFIER_LENGTH = 11;

const [P2PKH, P2SH, SAPLING, ORCHARD] = [0, 1, 2, 3];
const RECEIVER_LENGTHS = [20, 20, SAPLING_LENGTH, 43];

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

function parseUnified(text: string): Address | null {
  const items = decodeUnified("u", RECEIVER_LENGTHS, text);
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
  return encodeUnified("u", ORCHARD, orchard);
}
