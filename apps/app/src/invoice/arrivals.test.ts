import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyHistory, extendHistory, parseAddress } from "@nosnitch/zcash";
import { otherAddress, invoice as paid } from "../pay/fake-world.ts";
import type { HistoryState } from "../useHistory.ts";
import { arrivalOf } from "./arrivals.ts";

const { created } = paid;
const open = { ...paid, address: otherAddress };
const address = parseAddress(paid.address);
if (address?.kind !== "shielded" || !address.orchard) throw new Error("Not an Orchard address");
const receiver = address.orchard;
const payout = (time: number) => ({ receiver, zatoshi: 5n, height: 100, time });

function ready(
  newestBlocks: "reading" | "included" | "missing",
  payouts = [payout(created - 16 * 60), payout(created - 14 * 60), payout(created + 60)],
): HistoryState {
  return {
    status: "ready",
    history: extendHistory(emptyHistory(100), payouts, 100),
    newestBlocks,
  };
}

test("adds up what arrived since the invoice was made", () => {
  for (const newest of ["reading", "included", "missing"] as const)
    assert.deepEqual(arrivalOf(paid, [paid, open], ready(newest)), {
      status: "arrived",
      zatoshi: 10n,
      time: created + 60,
    });
});

test("does not guess which of two invoices with one address was paid", () => {
  const both = [paid, { ...paid, created: created + 30 }];
  for (const one of both) assert.equal(arrivalOf(one, both, ready("included")).status, "shared");
});

test("says that nothing arrived only after a complete check", () => {
  const statusWith = (state: HistoryState) => arrivalOf(open, [open], state).status;
  assert.equal(statusWith(ready("included")), "none");
  assert.equal(statusWith(ready("missing")), "unknown");
  assert.equal(statusWith(ready("reading")), "checking");
  assert.equal(statusWith({ status: "loading" }), "checking");
  assert.equal(statusWith({ status: "failed" }), "unknown");
});
