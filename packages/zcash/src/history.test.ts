import assert from "node:assert/strict";
import { test } from "node:test";
import {
  emptyHistory,
  extendHistory,
  findPayouts,
  historyFigures,
  historyRange,
  latestPayouts,
  payoutCount,
} from "./history.ts";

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

test("does not contain the receiver itself", () => {
  const history = extendHistory(emptyHistory(1), [payout(alice, 1)], 1);
  assert.equal(Buffer.from(history).includes(Buffer.from(alice.subarray(0, 8))), false);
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
