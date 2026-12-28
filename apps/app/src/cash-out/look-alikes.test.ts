import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyHistory, extendHistory } from "@nosnitch/zcash";
import { findLookAlikes } from "./look-alikes.ts";

const DAY = 86_400;
const NOW = 100 * DAY;
let height = 0;
const payout = (zatoshi: bigint, daysAgo: number) => {
  height += 1;
  return { receiver: new Uint8Array(43).fill(height), zatoshi, height, time: NOW - daysAgo * DAY };
};
const last = payout(1n, 0);
const historyOf = (...payouts: ReturnType<typeof payout>[]) =>
  extendHistory(emptyHistory(1), [...payouts, last], height);

test("finds the user's own payout, and counts only others that are as new", () => {
  const mine = { ...payout(1_000_000n, 2), note: "Logo" };
  const others = [payout(1_009_000n, 1), payout(995_000n, 1.5), payout(1_000_000n, 3)];
  const history = historyOf(mine, ...others);
  // A little less arrives in the cash-out than came in, because the wallet pays its fee.
  const found = findLookAlikes(999_000n, history, [mine]);
  assert.deepEqual([found.own?.note, found.others], ["Logo", 2]);
  assert.equal(found.largerThanHalf, 4);
});

test("takes the newest of several own payouts, and never counts them as others", () => {
  const [older, newer] = [payout(500n, 5), payout(500n, 1)].map((own) => ({ ...own, note: "" }));
  assert.ok(older && newer);
  // Two invoices with one address both list the same payout.
  const found = findLookAlikes(500n, historyOf(older, newer), [newer, older, newer]);
  assert.deepEqual([found.own, found.others], [newer, 0]);
});

test("compares with the last 7 days if no own payout is alike", () => {
  const mine = { ...payout(700n, 1), note: "" };
  const history = historyOf(mine, payout(500n, 6), payout(500n, 8), payout(506n, 1));
  const found = findLookAlikes(500n, history, [mine]);
  assert.deepEqual(found, { own: null, others: 1, largerThanHalf: 3 });
  assert.equal(findLookAlikes(5n, emptyHistory(1), []).others, 0);
});
