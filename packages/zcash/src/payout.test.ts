import assert from "node:assert/strict";
import { test } from "node:test";
import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { numberToBytesLE } from "@noble/curves/utils.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { deriveNote, type Note } from "./note.ts";
import { decodePoint, encodePoint } from "./pallas.ts";
import { openAction, readPayouts } from "./payout.ts";
import encryptionVectors from "./test-vectors/orchard-note-encryption.json" with { type: "json" };
import noteVectors from "./test-vectors/orchard-notes.json" with { type: "json" };
import type { Pool } from "./transaction.ts";

type NoteVector = (typeof noteVectors)[number];

const NU8 = 0x42e13092;
const zeros = (length: number) => new Uint8Array(length);
const [first, second] = noteVectors;
if (!first || !second) throw new Error("The test vectors are missing");

interface Contents extends Note {
  commitment: Uint8Array;
  ephemeralKey: Uint8Array;
  ephemeralSecret: bigint;
  format: number;
}

/** An action for an official note, with the commitment that the network accepted for it. */
function officialAction(vector: NoteVector, pool: Pool): Contents {
  const note: Note = {
    pool,
    receiver: hexToBytes(vector.receiver),
    zatoshi: BigInt(vector.zatoshi),
    nullifier: hexToBytes(vector.nullifier),
    seed: hexToBytes(vector.seed),
  };
  const { ephemeralKey, ephemeralSecret } = deriveNote(note);
  const commitment = pool === "orchard" ? vector.orchardCommitment : vector.ironwoodCommitment;
  const format = pool === "orchard" ? 2 : 3;
  return { ...note, commitment: hexToBytes(commitment), ephemeralKey, ephemeralSecret, format };
}

/** Encrypts whatever it is given with the all-zero outgoing key, the way any sender could. */
function seal(contents: Contents): Uint8Array {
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

const openPublic = (contents: Contents, branch = NU8) =>
  openAction({ pool: contents.pool, branch, data: seal(contents) }, zeros(32));

const summary = ({ receiver, zatoshi }: NoteVector) => ({
  receiver: hexToBytes(receiver),
  zatoshi: BigInt(zatoshi),
});

/** A version 6 transaction with one input, one output and the given Ironwood actions. */
function buildTransaction(actions: Uint8Array[]) {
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

/** A version 7 transaction with a transparent bundle and one Ironwood action. */
function buildBundledTransaction(action: Uint8Array) {
  const length = 1 + action.length + 1 + 32; // count, action, flags, anchor
  return concatBytes(
    Uint8Array.of(7, 0, 0, 0x80),
    zeros(12),
    Uint8Array.of(1, 4, 0, ...zeros(8)), // value of the Ironwood bundle
    Uint8Array.of(2, 0, 0, 3, 9, 9, 9), // two bundles, the first one transparent
    Uint8Array.of(4, 0, 253, length & 0xff, length >> 8, 1),
    action,
    zeros(1 + 32),
    Uint8Array.of(1, 4, 0, 2, 9, 9), // signatures and proofs
  );
}

test("opens the official Orchard outputs with their outgoing key", () => {
  for (const vector of encryptionVectors) {
    const parts = [
      vector.valueCommitment,
      vector.nullifier,
      "00".repeat(32), // spend key, not used by the reader
      vector.noteCommitment,
      vector.ephemeralKey,
      vector.noteCiphertext,
      vector.outCiphertext,
    ];
    const action = { pool: "orchard" as const, branch: NU8, data: hexToBytes(parts.join("")) };
    const payout = openAction(action, hexToBytes(vector.outgoingKey));
    assert.ok(payout);
    assert.equal(bytesToHex(payout.receiver), vector.receiver);
    assert.equal(payout.zatoshi, BigInt(vector.zatoshi));
  }
});

test("accepts the official note commitments of both pools", () => {
  for (const vector of noteVectors)
    for (const pool of ["orchard", "ironwood"] as const)
      assert.deepEqual(openPublic(officialAction(vector, pool)), summary(vector));
});

test("drops an output whose encrypted note is not the one the network accepted", () => {
  for (const pool of ["orchard", "ironwood"] as const) {
    const real = officialAction(first, pool);
    const other = officialAction(second, pool);
    const otherKey = concatBytes(real.receiver.subarray(0, 11), other.receiver.subarray(11));
    const otherDiversifier = concatBytes(
      other.receiver.subarray(0, 11),
      real.receiver.subarray(11),
    );
    const { commitment, ephemeralKey } = deriveNote({ ...real, seed: other.seed });
    const forgeries = {
      amount: { zatoshi: real.zatoshi + 1n },
      receiver: { receiver: otherKey },
      diversifier: { receiver: otherDiversifier },
      nullifier: { nullifier: other.nullifier },
      commitment: { commitment: other.commitment },
      // The next three have a matching commitment, but the receiver could never find the note.
      "ephemeral secret": { seed: other.seed, commitment, ephemeralKey },
      "ephemeral key": { ephemeralKey: other.ephemeralKey },
      "note format": { format: 5 - real.format },
    };
    for (const [name, change] of Object.entries(forgeries))
      assert.equal(openPublic({ ...real, ...change }), null, `${pool}: ${name}`);
  }
});

test("stops at an unknown note format only after an unknown network upgrade", () => {
  const unknown = { ...officialAction(first, "ironwood"), format: 4 };
  assert.equal(openPublic(unknown), null);
  assert.throws(() => openPublic(unknown, 0x12345678), /note format in consensus branch 12345678/);
});

test("lists public outputs and skips private ones", () => {
  const [a, b] = [first, second].map((vector) => seal(officialAction(vector, "ironwood")));
  assert.ok(a && b);
  assert.deepEqual(readPayouts(buildTransaction([a, zeros(820), b])), [first, second].map(summary));
});

test("reads the bundles of a version 7 transaction", () => {
  const action = seal(officialAction(first, "ironwood"));
  assert.deepEqual(readPayouts(buildBundledTransaction(action)), [summary(first)]);
});

test("rejects transactions that are cut short, too long or of another version", () => {
  const transaction = buildTransaction([zeros(820)]);
  assert.deepEqual(readPayouts(transaction), []);
  assert.throws(() => readPayouts(transaction.subarray(0, -1)), RangeError);
  assert.throws(() => readPayouts(concatBytes(transaction, zeros(1))), /Unexpected data/);
  assert.throws(() => readPayouts(Uint8Array.of(8, 0, 0, 0x80)), /version 8/);
});

test("finds nothing in transactions older than Orchard", () => {
  assert.deepEqual(readPayouts(Uint8Array.of(4, 0, 0, 0x80)), []);
});
