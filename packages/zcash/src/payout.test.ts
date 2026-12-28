import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesToHex, concatBytes, hexToBytes } from "@noble/hashes/utils.js";
import { buildTransaction, type Contents, seal } from "./fake-payout.ts";
import { deriveNote, type Note } from "./note.ts";
import { openAction, readPayouts } from "./payout.ts";
import encryptionVectors from "./test-vectors/orchard-note-encryption.json" with { type: "json" };
import noteVectors from "./test-vectors/orchard-notes.json" with { type: "json" };
import type { Pool } from "./transaction.ts";

type NoteVector = (typeof noteVectors)[number];

const NU8 = 0x42e13092;
const zeros = (length: number) => new Uint8Array(length);
const [first, second] = noteVectors;
if (!first || !second) throw new Error("The test vectors are missing");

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

const openPublic = (contents: Contents, branch = NU8) =>
  openAction({ pool: contents.pool, branch, data: seal(contents) }, zeros(32));

const summary = ({ receiver, zatoshi }: NoteVector) => ({
  receiver: hexToBytes(receiver),
  zatoshi: BigInt(zatoshi),
});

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
