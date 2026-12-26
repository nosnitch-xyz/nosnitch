import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { swapStatus } from "./status.ts";
// Real answers without the quote: published by splitz-protocol/splitz (pending) and
// ZecDoor/zecdoor (success, refunded) on GitHub.
import statuses from "./test-answers/statuses.json" with { type: "json" };

function answer(body: unknown, status = 200) {
  const response = new Response(JSON.stringify(body), { status });
  return mock.method(globalThis, "fetch", () => Promise.resolve(response)).mock;
}

afterEach(() => {
  mock.restoreAll();
});

test("reads a swap that waits for the deposit", async () => {
  const fetched = answer(statuses.pending);
  assert.deepEqual(await swapStatus("t1&x"), {
    status: "PENDING_DEPOSIT",
    deposited: null,
    amountIn: null,
    amountOut: null,
    refunded: 0n,
    originTxs: [],
    destinationTxs: [],
  });
  const url = "https://1click.chaindefuser.com/v0/status?depositAddress=t1%26x";
  assert.equal(fetched.calls[0]?.arguments[0], url);
});

test("reads the amounts and transactions of a finished swap", async () => {
  answer(statuses.success);
  assert.deepEqual(await swapStatus("a"), {
    status: "SUCCESS",
    deposited: 2_097_000n,
    amountIn: 2_097_000n,
    amountOut: 129_969n,
    refunded: 0n,
    originTxs: statuses.success.swapDetails.originChainTxHashes.map(({ hash }) => hash),
    destinationTxs: ["51958c7306d61dccc29afc6ba7090b8a43cdd194cd20a11539d59dc897f8a83d"],
  });
});

test("reads a refund", async () => {
  answer(statuses.refunded);
  const swap = await swapStatus("a");
  assert.ok(swap.status === "REFUNDED");
  assert.deepEqual([swap.deposited, swap.refunded, swap.amountOut], [30_000n, 29_240n, null]);
  assert.equal(swap.originTxs.length, 2);
});

test("knows an address that 1Click does not know", async () => {
  answer({ message: "Deposit address a not found" }, 404);
  assert.deepEqual(await swapStatus("a"), { status: "NOT_FOUND" });
});

test("refuses an unknown status and a broken amount", async () => {
  answer({ ...statuses.pending, status: "PAID" });
  await assert.rejects(swapStatus("a"), { problem: "unexpected" });
  answer({ ...statuses.success, swapDetails: { amountOut: "1.5" } });
  await assert.rejects(swapStatus("a"), { problem: "unexpected" });
});
