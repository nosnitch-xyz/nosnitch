import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { numberToBytesLE } from "@noble/curves/utils.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { deriveNote, type Note } from "./note.ts";
import { decodePoint, encodePoint } from "./pallas.ts";

// Makes payouts for tests, the way the bridge makes them.

const zeros = (length: number) => new Uint8Array(length);

export interface Contents extends Note {
  commitment: Uint8Array;
  ephemeralKey: Uint8Array;
  ephemeralSecret: bigint;
  format: number;
}

/** Encrypts whatever it is given with the all-zero outgoing key, the way any sender could. */
export function seal(contents: Contents): Uint8Array {
  const { commitment, ephemeralKey, ephemeralSecret, receiver } = contents;
  const encrypt = (personalization: string, plaintext: Uint8Array, ...parts: Uint8Array[]) => {
    const key = blake2b(concatBytes(...parts), {
      dkLen: 32,
      personalization: utf8ToBytes(personalization),
    });
    return chacha20poly1305(key, zeros(12)).encrypt(plaintext);
  };
  const transmissionKey = receiver.subarray(11);
  const sharedSecret = decodePoint(transmissionKey).multiplyUnsafe(ephemeralSecret);
  const note = concatBytes(
    Uint8Array.of(contents.format),
    receiver.subarray(0, 11),
    numberToBytesLE(contents.zatoshi, 8),
    contents.seed,
    zeros(512), // memo
  );
  const outgoing = concatBytes(transmissionKey, numberToBytesLE(ephemeralSecret, 32));
  const valueCommitment = zeros(32); // hides the amount, not used by the reader
  return concatBytes(
    valueCommitment,
    contents.nullifier,
    zeros(32), // spend key, not used by the reader
    commitment,
    ephemeralKey,
    encrypt("Zcash_OrchardKDF", note, encodePoint(sharedSecret), ephemeralKey),
    encrypt("Zcash_Orchardock", outgoing, zeros(32), valueCommitment, commitment, ephemeralKey),
  );
}

/** A version 6 transaction with one input, one output and the given Ironwood actions. */
export function buildTransaction(actions: Uint8Array[]) {
  return concatBytes(
    Uint8Array.of(6, 0, 0, 0x80),
    zeros(16),
    Uint8Array.of(1, ...zeros(36), 2, 0, 0, ...zeros(4)),
    Uint8Array.of(1, ...zeros(8), 1, 0),
    Uint8Array.of(0, 0, 0, actions.length),
    ...actions,
    zeros(1 + 8 + 32),
    Uint8Array.of(3, 0, 0, 0),
    zeros(64 * actions.length + 64),
  );
}

/** A transaction with one payout that the app accepts as genuine. */
export function payoutTransaction(receiver: Uint8Array, zatoshi: bigint): Uint8Array {
  const note: Note = {
    pool: "ironwood",
    receiver,
    zatoshi,
    nullifier: numberToBytesLE(zatoshi, 32),
    seed: zeros(32).fill(1),
  };
  return buildTransaction([seal({ ...note, ...deriveNote(note), format: 3 })]);
}
