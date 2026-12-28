import { numberToBytesLE } from "@noble/curves/utils.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { groupHash, type Point } from "./pallas.ts";

const chunkPoints = new Map<number, Point>();

/** One of 1024 fixed points. Computing them all takes about half a second, so do it on demand. */
function chunkPoint(chunk: number): Point {
  const known = chunkPoints.get(chunk);
  if (known) return known;
  const point = groupHash("z.cash:SinsemillaS", numberToBytesLE(chunk, 4));
  chunkPoints.set(chunk, point);
  return point;
}

/**
 * SinsemillaShortCommit: the x-coordinate of a Sinsemilla hash plus a blind (5.4.1.9 and 5.4.8.4 of
 * https://zips.z.cash/protocol/protocol.pdf). `bits` is the length of the message.
 */
export function sinsemillaCommitment(domain: string, bits: bigint) {
  const hashStart = groupHash("z.cash:SinsemillaQ", utf8ToBytes(`${domain}-M`));
  const blindingBase = groupHash(`${domain}-r`, new Uint8Array());
  return (message: bigint, randomness: bigint): bigint => {
    let point = hashStart;
    for (let offset = 0n; offset < bits; offset += 10n) {
      const chunk = Number((message >> offset) & 1023n);
      // The specification rejects sums of equal points. Finding one would mean breaking the curve.
      point = point.double().add(chunkPoint(chunk));
    }
    return point.add(blindingBase.multiplyUnsafe(randomness)).toAffine().x;
  };
}
