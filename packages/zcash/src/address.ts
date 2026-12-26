import { sha256 } from "@noble/hashes/sha2.js";
import { bech32, bech32m, createBase58check } from "@scure/base";
import { ByteReader } from "./byte-reader.ts";
import { unjumble } from "./f4jumble.ts";

/** `orchard` is the 43-byte receiver that bridge payouts go to, or null if there is none. */
export type Address = { kind: "transparent" } | { kind: "shielded"; orchard: Uint8Array | null };

const TRANSPARENT_PREFIXES = new Set([0x1cb8, 0x1cbd]);
const TRANSPARENT_LENGTH = 22;
const SAPLING_LENGTH = 43;
const ORCHARD_TYPECODE = 3;
const ORCHARD_LENGTH = 43;
const PADDING_LENGTH = 16;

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
  const { prefix, bytes } = bech32m.decodeToBytes(text, false);
  const message = unjumble(bytes);
  // The padding repeats the prefix, filled up with zeros.
  const padding = message.subarray(-PADDING_LENGTH);
  const padded = padding.every((byte, i) => byte === (prefix.charCodeAt(i) || 0));
  if (prefix !== "u" || !padded) return null;

  const reader = new ByteReader(message.subarray(0, -PADDING_LENGTH));
  let orchard: Uint8Array | null = null;
  while (!reader.done) {
    const typecode = reader.compactSize();
    const receiver = reader.take(reader.compactSize());
    if (typecode !== ORCHARD_TYPECODE) continue;
    if (receiver.length !== ORCHARD_LENGTH) return null;
    orchard = receiver;
  }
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
