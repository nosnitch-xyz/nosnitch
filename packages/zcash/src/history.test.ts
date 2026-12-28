import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import {
  emptyHistory,
  extendHistory,
  findPayouts,
  findWalletPayouts,
  historyFigures,
  historyRange,
  latestPayouts,
  payoutCount,
} from "./history.ts";
import vectors from "./test-vectors/viewing-keys.json" with { type: "json" };
import { newReceiver, parseViewingKey, receiverAt } from "./viewing-key.ts";

const alice = new Uint8Array(43).fill(1);
const bob = new Uint8Array(43).fill(2);
const payout = (receiver: Uint8Array, height: number, zatoshi = 5n) => ({
  receiver,
  height,
  zatoshi,
  time: height * 25,
});

test("finds the payouts to one receiver across several updates", () => {
  const large = 2n ** 53n + 1n;
  const first = extendHistory(emptyHistory(100), [payout(alice, 100), payout(bob, 101)], 110);
  const history = extendHistory(first, [payout(alice, 111, large)], 120);
  assert.deepEqual(historyRange(history), { from: 100, to: 120 });
  assert.deepEqual(findPayouts(history, alice), [
    { zatoshi: 5n, height: 100, time: 2500 },
    { zatoshi: large, height: 111, time: 2775 },
  ]);
  assert.deepEqual(findPayouts(history, new Uint8Array(43)), []);
});

test("lists the newest payouts first", () => {
  const payouts = [payout(alice, 1), payout(bob, 2), payout(alice, 3)];
  const history = extendHistory(emptyHistory(1), payouts, 3);
  assert.equal(payoutCount(history), 3);
  const heights = (limit: number) => latestPayouts(history, limit).map(({ height }) => height);
  assert.deepEqual(heights(2), [3, 2]);
  assert.deepEqual(heights(9), [3, 2, 1]);
});

test("finds the payouts to all addresses of a wallet", async () => {
  const key = parseViewingKey(vectors[0]?.full ?? "");
  assert.ok(key);
  const strangers = Array.from({ length: 1500 }, () => new Uint8Array(randomBytes(43)));
  const timeBased = 2n ** 32n + 1_800_000_000n;
  const receivers = [
    receiverAt(key, 0n),
    ...strangers,
    receiverAt(key, timeBased),
    newReceiver(key),
  ];
  const payouts = receivers.map((receiver, i) => payout(receiver, i + 1, BigInt(i)));
  const found = await findWalletPayouts(extendHistory(emptyHistory(1), payouts, 9999), key);
  assert.deepEqual(
    found.map(({ zatoshi }) => zatoshi),
    [0n, 1501n, 1502n],
  );
  assert.deepEqual([found[0]?.index, found[1]?.index], [0n, timeBased]);
});

test("does not contain the key that completes an address", () => {
  const receiver = Uint8Array.from({ length: 43 }, (_, i) => i + 100);
  const history = extendHistory(emptyHistory(1), [payout(receiver, 1)], 1);
  assert.equal(Buffer.from(history).includes(Buffer.from(receiver.subarray(11, 13))), false);
});

test("rejects damaged files and payouts outside the new blocks", () => {
  const history = extendHistory(emptyHistory(1), [payout(alice, 1)], 10);
  assert.throws(() => historyRange(history.subarray(0, -1)), /damaged/);
  assert.throws(() => extendHistory(history, [payout(bob, 10)], 20), RangeError);
  assert.throws(() => extendHistory(history, [payout(bob, 21)], 20), RangeError);
});

test("adds up payouts by day and by receiver", () => {
  const day = 86_400;
  const at = (receiver: Uint8Array, height: number, time: number, zatoshi: bigint) => ({
    ...payout(receiver, height, zatoshi),
    time,
  });
  const payouts = [
    at(alice, 1, 10 * day + 5, 1n),
    at(bob, 2, 11 * day - 1, 2n),
    at(alice, 3, 12 * day, 4n),
    at(alice, 4, 12 * day - 1, 8n), // block times may run backwards a little
  ];
  assert.deepEqual(historyFigures(extendHistory(emptyHistory(1), payouts, 4)), {
    payouts: 4,
    zatoshi: 15n,
    receivers: 2,
    linkedPayouts: 3,
    mostToOne: 3,
    days: [
      { start: 10 * day, payouts: 2, zatoshi: 3n },
      { start: 11 * day, payouts: 1, zatoshi: 8n },
      { start: 12 * day, payouts: 1, zatoshi: 4n },
    ],
  });
  assert.deepEqual(historyFigures(emptyHistory(1)).days, []);
});
