import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import vectors from "./test-vectors/usdt-transfers.json" with { type: "json" };
import { watchTransfer } from "./watch.ts";

const { succeeded, failed } = vectors;
const { transaction, receipt } = succeeded;
const RECIPIENT = "0x993f3026b59c63b3e519073630d24ede0e0b04c9";
const BEFORE = { number: "0x8707504" };

interface Look {
  final?: object;
  receipt?: object | null;
  transaction?: object | null;
  count?: string;
}

/** Shows the watcher one state of the chain after another. The last one stays. */
function watch(looks: Look[], signal = new AbortController().signal) {
  let index = -1;
  const read = (method: string) => {
    if (method === "eth_getBlockByNumber") index = Math.min(index + 1, looks.length - 1);
    const look = looks[index] ?? {};
    const answers: Record<string, unknown> = {
      eth_getBlockByNumber: look.final ?? succeeded.block,
      eth_getTransactionReceipt: look.receipt ?? null,
      eth_getTransactionByHash: look.transaction ?? null,
      eth_getTransactionCount: look.count,
    };
    return Promise.resolve(answers[method]);
  };
  return watchTransfer(read, transaction.hash, RECIPIENT, signal);
}

beforeEach(() => {
  mock.method(globalThis, "setTimeout", (callback: () => void) => setImmediate(callback));
});
afterEach(() => {
  mock.restoreAll();
});

test("waits until the block is final", async () => {
  const states: Look[] = [{ transaction }, { receipt, final: BEFORE }, { receipt }];
  assert.equal(await watch(states), "succeeded");
  const reverted = { ...failed.receipt, transactionHash: transaction.hash, blockNumber: "0x1" };
  assert.equal(await watch([{ receipt: reverted }]), "failed");
});

test("notices that another transaction took its place", async () => {
  const used = { count: "0x148a8f" };
  assert.equal(await watch([{ transaction }, { count: "0x148a8e" }, used, used]), "replaced");
  // A server that is behind can miss a receipt once.
  assert.equal(await watch([{ transaction }, used, { receipt }]), "succeeded");
});

test("keeps looking after a failed read, and stops when told", async () => {
  assert.equal(await watch([{ transaction }, { transaction: {} }, { receipt }]), "succeeded");
  const controller = new AbortController();
  const result = watch([{}], controller.signal);
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
});
