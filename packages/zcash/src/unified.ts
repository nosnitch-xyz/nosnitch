import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { bech32m } from "@scure/base";
import { ByteReader } from "./byte-reader.ts";
import { jumble, unjumble } from "./f4jumble.ts";

// Unified addresses and viewing keys, https://zips.z.cash/zip-0316. This is revision 0, which is what
// wallets use. Revision 2, with prefixes such as "zu" and "tu", is a draft and not supported.

const PADDING_LENGTH = 16;

/** The prefix, filled up with zeros. */
function paddingOf(prefix: string): Uint8Array {
  const padding = new Uint8Array(PADDING_LENGTH);
  padding.set(utf8ToBytes(prefix));
  return padding;
}

/** Items like an expiry date, which nobody may ignore. Revision 0 forbids them. */
function isCritical(typecode: number): boolean {
  return typecode >= 0xe0 && typecode <= 0xfc;
}

/** Reads the items by typecode. `lengths` has the length of each known one. Throws if anything is wrong. */
export function decodeUnified(
  prefix: string,
  lengths: readonly number[],
  text: string,
): Map<number, Uint8Array> {
  const decoded = bech32m.decodeToBytes(text, false);
  const message = unjumble(decoded.bytes);
  const padding = message.subarray(-PADDING_LENGTH);
  if (decoded.prefix !== prefix || !paddingOf(prefix).every((byte, i) => byte === padding[i]))
    throw new Error("Wrong prefix");

  const reader = new ByteReader(message.subarray(0, -PADDING_LENGTH));
  const items = new Map<number, Uint8Array>();
  let previous = -1;
  while (!reader.done) {
    const typecode = reader.compactSize();
    const item = reader.take(reader.compactSize());
    const hasRightLength = item.length === (lengths[typecode] ?? item.length);
    if (typecode <= previous || isCritical(typecode) || !hasRightLength)
      throw new Error(`Invalid item ${String(typecode)}`);
    items.set(typecode, item);
    previous = typecode;
  }
  return items;
}

/** Writes a unified text with a single item. */
export function encodeUnified(prefix: string, typecode: number, item: Uint8Array): string {
  const message = concatBytes(Uint8Array.of(typecode, item.length), item, paddingOf(prefix));
  return bech32m.encode(prefix, bech32m.toWords(jumble(message)), false);
}
