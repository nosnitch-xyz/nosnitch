import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyHistory, extendHistory } from "@nosnitch/zcash";
import type { HistoryState } from "../useHistory.ts";
import { checkAddress } from "./address-check.ts";

const paid = new Uint8Array(43).fill(1);
const fresh = new Uint8Array(43).fill(2);
const payout = { receiver: paid, zatoshi: 1n, height: 100, time: 0 };
const history = extendHistory(emptyHistory(100), [payout, payout], 100);

function ready(newestBlocks: "reading" | "included" | "missing"): HistoryState {
  return { status: "ready", history, newestBlocks };
}

test("counts past payouts, even before the newest blocks are there", () => {
  for (const state of [ready("reading"), ready("included"), ready("missing")])
    assert.deepEqual(checkAddress(state, paid, true), { status: "used", payouts: 2 });
});

test("calls an address unused only after a complete check", () => {
  assert.equal(checkAddress(ready("included"), fresh, false).status, "unused");
  assert.equal(checkAddress(ready("missing"), fresh, false).status, "incomplete");
  assert.equal(checkAddress(ready("reading"), fresh, false).status, "checking");
  assert.equal(checkAddress({ status: "loading" }, fresh, false).status, "checking");
  assert.equal(checkAddress({ status: "failed" }, fresh, false).status, "failed");
});

test("knows an address that this browser used, whatever the network says", () => {
  for (const state of [ready("included"), { status: "loading" }, { status: "failed" }] as const)
    assert.equal(checkAddress(state, fresh, true).status, "reused");
});
