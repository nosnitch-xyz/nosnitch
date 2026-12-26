import assert from "node:assert/strict";
import { test } from "node:test";
import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { bytesToHex, concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { openAction, readPayouts } from "./payout.ts";
import vectors from "./test-vectors/orchard-note-encryption.json" with { type: "json" };

type Vector = (typeof vectors)[number];

const zeros = (length: number) => new Uint8Array(length);

function buildAction(vector: Vector, outCiphertext = hexToBytes(vector.outCiphertext)) {
  return concatBytes(
    hexToBytes(vector.valueCommitment),
    zeros(64), // nullifier and spend key, unused here
    hexToBytes(vector.noteCommitment),
    hexToBytes(vector.ephemeralKey),
    hexToBytes(vector.noteCiphertext),
    outCiphertext,
  );
}

/** The same output, sealed the way the bridge does it: with an all-zero outgoing key. */
function buildPublicAction(vector: Vector) {
  const parts = [vector.valueCommitment, vector.noteCommitment, vector.ephemeralKey];
  const key = blake2b(concatBytes(zeros(32), ...parts.map(hexToBytes)), {
    dkLen: 32,
    personalization: utf8ToBytes("Zcash_Orchardock"),
  });
  const sealed = chacha20poly1305(key, zeros(12)).encrypt(hexToBytes(vector.outPlaintext));
  return buildAction(vector, sealed);
}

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

const summary = (vector: Vector) => ({
  receiver: vector.receiver,
  zatoshi: BigInt(vector.zatoshi),
});

test("opens the official Orchard outputs with their outgoing key", () => {
  for (const vector of vectors) {
    const payout = openAction(buildAction(vector), hexToBytes(vector.outgoingKey));
    assert.ok(payout);
    assert.deepEqual({ ...payout, receiver: bytesToHex(payout.receiver) }, summary(vector));
  }
});

test("lists public outputs and skips private ones", () => {
  const [first, second, third] = vectors;
  assert.ok(first && second && third);
  const transaction = buildTransaction([
    buildPublicAction(first),
    buildAction(second),
    buildPublicAction(third),
  ]);
  const payouts = readPayouts(transaction);
  assert.deepEqual(
    payouts.map(({ receiver, zatoshi }) => ({ receiver: bytesToHex(receiver), zatoshi })),
    [summary(first), summary(third)],
  );
});

test("rejects transactions that are cut short, too long or of another version", () => {
  const transaction = buildTransaction([zeros(820)]);
  assert.deepEqual(readPayouts(transaction), []);
  assert.throws(() => readPayouts(transaction.subarray(0, -1)), RangeError);
  assert.throws(() => readPayouts(concatBytes(transaction, zeros(1))), /Unexpected data/);
  assert.throws(() => readPayouts(Uint8Array.of(7, 0, 0, 0x80)), /version 7/);
});

test("finds nothing in transactions older than Orchard", () => {
  assert.deepEqual(readPayouts(Uint8Array.of(4, 0, 0, 0x80)), []);
});
