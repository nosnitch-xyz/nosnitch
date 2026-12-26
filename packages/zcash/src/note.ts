import { bytesToNumberLE, numberToBytesLE } from "@noble/curves/utils.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { encodePoint, groupHash, Pallas, type Point } from "./pallas.ts";
import type { Pool } from "./transaction.ts";

// Section numbers refer to the Zcash protocol specification, https://zips.z.cash/protocol/protocol.pdf

export interface Note {
  pool: Pool;
  /** Diversifier (11 bytes) and transmission key (32 bytes). */
  receiver: Uint8Array;
  zatoshi: bigint;
  /** The nullifier in the same action, which makes the note unique. */
  nullifier: Uint8Array;
  seed: Uint8Array;
}

/** Two points, a 64-bit amount and two 255-bit field elements. */
const MESSAGE_BITS = 1086n;
/** Where the last field element starts. */
const PSI_OFFSET = 831n;

const hashStart = groupHash("z.cash:SinsemillaQ", utf8ToBytes("z.cash:Orchard-NoteCommit-M"));
const blindingBase = groupHash("z.cash:Orchard-NoteCommit-r", new Uint8Array());
const chunkPoints = new Map<number, Point>();

/** One of 1024 fixed points. Computing them all takes about half a second, so do it on demand. */
function chunkPoint(chunk: number): Point {
  const known = chunkPoints.get(chunk);
  if (known) return known;
  const point = groupHash("z.cash:SinsemillaS", numberToBytesLE(chunk, 4));
  chunkPoints.set(chunk, point);
  return point;
}

/** The x-coordinate of NoteCommit^Orchard (5.4.8.4), a Sinsemilla hash (5.4.1.9) plus a blind. */
function commit(message: bigint, randomness: bigint): Uint8Array {
  let point = hashStart;
  for (let offset = 0n; offset < MESSAGE_BITS; offset += 10n) {
    const chunk = Number((message >> offset) & 1023n);
    // The specification rejects sums of equal points. Finding one would mean breaking the curve.
    point = point.double().add(chunkPoint(chunk));
  }
  return numberToBytesLE(point.add(blindingBase.multiplyUnsafe(randomness)).toAffine().x, 32);
}

/** Derives what a genuine action holds for this note (4.7.3, with ZIP 2005 for Ironwood). */
export function deriveNote({ pool, receiver, zatoshi, nullifier, seed }: Note) {
  const expandSeed = (domain: number, ...input: Uint8Array[]) =>
    bytesToNumberLE(
      blake2b(concatBytes(seed, Uint8Array.of(domain), ...input), {
        personalization: utf8ToBytes("Zcash_ExpandSeed"),
      }),
    );
  const { Fn, Fp } = Pallas;
  const base = groupHash("z.cash:Orchard-gd", receiver.subarray(0, 11));
  const contents = concatBytes(
    encodePoint(base),
    receiver.subarray(11),
    numberToBytesLE(zatoshi, 8),
    nullifier,
  );
  const psi = Fp.create(expandSeed(9, nullifier));
  const randomness = Fn.create(
    pool === "ironwood"
      ? expandSeed(11, contents, numberToBytesLE(psi, 32))
      : expandSeed(5, nullifier),
  );
  const ephemeralSecret = Fn.create(expandSeed(4, nullifier));
  return {
    commitment: commit(bytesToNumberLE(contents) | (psi << PSI_OFFSET), randomness),
    ephemeralSecret,
    ephemeralKey: encodePoint(base.multiplyUnsafe(ephemeralSecret)),
  };
}
