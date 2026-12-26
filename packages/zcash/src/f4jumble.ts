import { blake2b } from "@noble/hashes/blake2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";

const HASH_LENGTH = 64;

function xor(a: Uint8Array, b: Uint8Array): Uint8Array {
  return a.map((byte, i) => byte ^ (b[i] ?? 0));
}

function hash(name: "G" | "H", round: number, block: number, data: Uint8Array, dkLen: number) {
  const suffix = Uint8Array.of(round, block & 0xff, block >> 8);
  const personalization = concatBytes(utf8ToBytes(`UA_F4Jumble_${name}`), suffix);
  return blake2b(data, { dkLen, personalization });
}

function expand(round: number, data: Uint8Array, length: number): Uint8Array {
  const blocks = Array.from({ length: Math.ceil(length / HASH_LENGTH) }, (_, block) =>
    hash("G", round, block, data, HASH_LENGTH),
  );
  return concatBytes(...blocks).subarray(0, length);
}

/** F4Jumble, the scrambling step of unified addresses (ZIP 316). */
export function jumble(message: Uint8Array): Uint8Array {
  const split = Math.min(HASH_LENGTH, Math.floor(message.length / 2));
  const a = message.subarray(0, split);
  const b = message.subarray(split);
  const x = xor(b, expand(0, a, b.length));
  const y = xor(a, hash("H", 0, 0, x, split));
  const d = xor(x, expand(1, y, x.length));
  const c = xor(y, hash("H", 1, 0, d, split));
  return concatBytes(c, d);
}

/** Reverses F4Jumble. */
export function unjumble(message: Uint8Array): Uint8Array {
  const split = Math.min(HASH_LENGTH, Math.floor(message.length / 2));
  const c = message.subarray(0, split);
  const d = message.subarray(split);
  const y = xor(c, hash("H", 1, 0, d, split));
  const x = xor(d, expand(1, y, d.length));
  const a = xor(y, hash("H", 0, 0, x, split));
  const b = xor(x, expand(0, a, x.length));
  return concatBytes(a, b);
}
