import { weierstrass } from "@noble/curves/abstract/weierstrass.js";
import { bytesToNumberLE, numberToBytesLE } from "@noble/curves/utils.js";

const SIGN_BIT = 1n << 255n;

const Pallas = weierstrass({
  p: 0x40000000000000000000000000000000224698fc094cf91b992d30ed00000001n,
  n: 0x40000000000000000000000000000000224698fc0994a8dd8c46eb2100000001n,
  h: 1n,
  a: 0n,
  b: 5n,
  Gx: 0x40000000000000000000000000000000224698fc094cf91b992d30ed00000000n,
  Gy: 2n,
});

function decodePoint(bytes: Uint8Array) {
  const { Fp } = Pallas;
  const encoded = bytesToNumberLE(bytes);
  const isOdd = encoded >= SIGN_BIT;
  const x = isOdd ? encoded - SIGN_BIT : encoded;
  const y = Fp.sqrt(Fp.add(Fp.pow(x, 3n), 5n));
  const point = Pallas.fromAffine({ x, y: ((y & 1n) === 1n) === isOdd ? y : Fp.neg(y) });
  point.assertValidity();
  return point;
}

/** Multiplies an encoded point by an encoded scalar. Throws if either one is invalid. */
export function multiply(scalar: Uint8Array, point: Uint8Array): Uint8Array {
  // Not constant time. Safe here, because both values come from public chain data.
  const { x, y } = decodePoint(point).multiplyUnsafe(bytesToNumberLE(scalar)).toAffine();
  return numberToBytesLE((y & 1n) === 1n ? x + SIGN_BIT : x, 32);
}
