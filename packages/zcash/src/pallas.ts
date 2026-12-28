import {
  createHasher,
  isogenyMap,
  mapToCurveSimpleSWU,
} from "@noble/curves/abstract/hash-to-curve.js";
import { type WeierstrassPoint, weierstrass } from "@noble/curves/abstract/weierstrass.js";
import { bytesToNumberLE, numberToBytesLE } from "@noble/curves/utils.js";
import { blake2b } from "@noble/hashes/blake2.js";

// Section numbers refer to the Zcash protocol specification, https://zips.z.cash/protocol/protocol.pdf
// Nothing here runs in constant time. Payouts are public chain data. A viewing key is not, so use one
// only on its owner's device, where nobody else can measure the time.

export type Point = WeierstrassPoint<bigint>;

const SIGN_BIT = 1n << 255n;

export const Pallas = weierstrass({
  p: 0x40000000000000000000000000000000224698fc094cf91b992d30ed00000001n,
  n: 0x40000000000000000000000000000000224698fc0994a8dd8c46eb2100000001n,
  h: 1n,
  a: 0n,
  b: 5n,
  Gx: 0x40000000000000000000000000000000224698fc094cf91b992d30ed00000000n,
  Gy: 2n,
});
const { Fp } = Pallas;

/** Throws if the bytes are not the one valid encoding of a point. */
export function decodePoint(bytes: Uint8Array): Point {
  const encoded = bytesToNumberLE(bytes);
  const isOdd = encoded >= SIGN_BIT;
  const x = isOdd ? encoded - SIGN_BIT : encoded;
  const y = Fp.sqrt(Fp.add(Fp.pow(x, 3n), 5n));
  const point = Pallas.fromAffine({ x, y: ((y & 1n) === 1n) === isOdd ? y : Fp.neg(y) });
  point.assertValidity();
  return point;
}

export function encodePoint(point: Point): Uint8Array {
  const { x, y } = point.toAffine();
  return numberToBytesLE((y & 1n) === 1n ? x + SIGN_BIT : x, 32);
}

// Hashing goes through iso-Pallas, y² = x³ + ax + 1265, and an isogeny back to Pallas (5.4.9.8).
const mapToIsoPallas = mapToCurveSimpleSWU(Fp, {
  A: 0x18354a2eb0ea8c9c49be2d7258370742b74134581a27a59f92bb4b0b657a014bn,
  B: 1265n,
  Z: Fp.create(-13n),
});
const mapToPallas = isogenyMap(Fp, [
  [
    0x1c71c71c71c71c71c71c71c71c71c71c8102eea8e7b06eb6eebec06955555580n,
    0x17329b9ec525375398c7d7ac3d98fd13380af066cfeb6d690eb64faef37ea4f7n,
    0x3509afd51872d88e267c7ffa51cf412a0f93b82ee4b994958cf863b02814fb76n,
    0x0e38e38e38e38e38e38e38e38e38e38e4081775473d8375b775f6034aaaaaaabn,
  ],
  [
    0x325669becaecd5d11d13bf2a7f22b105b4abf9fb9a1fc81c2aa3af1eae5b6604n,
    0x1d572e7ddc099cff5a607fcce0494a799c434ac1c96b6980c47f2ab668bcd71fn,
    1n,
  ],
  [
    0x025ed097b425ed097b425ed097b425ed0ac03e8e134eb3e493e53ab371c71c4fn,
    0x3fb98ff0d2ddcadd303216cce1db9ff11765e924f745937802e2be87d225b234n,
    0x1a84d7ea8c396c47133e3ffd28e7a09507c9dc17725cca4ac67c31d8140a7dbbn,
    0x1a12f684bda12f684bda12f684bda12f7642b01ad461bad25ad985b5e38e38e4n,
  ],
  [
    0x40000000000000000000000000000000224698fc094cf91b992d30ecfffffde5n,
    0x17033d3c60c68173573b3d7f7d681310d976bbfabbc5661d4d90ab820b12320an,
    0x0c02c5bcca0e6b7f0790bfb3506defb65941a3a4a97aa1b35a28279b1d1b42aen,
    1n,
  ],
]);

const hasher = createHasher(
  Pallas,
  ([input = 0n]) => {
    const { x, y } = mapToIsoPallas(input);
    return mapToPallas(x, y);
  },
  { DST: "unused", expand: "xmd", hash: blake2b, p: Fp.ORDER, m: 1, k: 256 },
);

/** Hashes a message to a point whose discrete logarithm nobody knows (GroupHash, 5.4.9.8). */
export function groupHash(domain: string, message: Uint8Array): Point {
  return hasher.hashToCurve(message, { DST: `${domain}-pallas_XMD:BLAKE2b_SSWU_RO_` });
}
