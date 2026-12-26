import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { addressWord, uintWord } from "./abi.ts";
import vectors from "./test-vectors/usdt-transfers.json" with { type: "json" };
import { readTransfer, transferOutcome } from "./transfer.ts";

const { succeeded, failed, several } = vectors;
const RECIPIENT = "0x993f3026b59c63b3e519073630d24ede0e0b04c9";
const HASH = succeeded.transaction.hash;

interface Answers {
  transaction: object | null;
  block: object;
  receipt: object | null;
}

/** Publicnode refuses old receipts and unknown transactions in this way. */
const refusal = () => Response.json(vectors.publicnodeRefusal.body, { status: 403 });

function answerWith(bnbChain: Answers | null, publicnode: Answers | null) {
  mock.method(globalThis, "fetch", (server: string, { body }: { body: string }) => {
    const { method } = JSON.parse(body) as { method: string };
    const answers = server.includes("publicnode") ? publicnode : bnbChain;
    const results: Record<string, unknown> = {
      eth_getTransactionByHash: answers?.transaction,
      eth_getBlockByHash: answers?.block,
      eth_getTransactionReceipt: answers?.receipt,
    };
    const result = results[method];
    if (result === undefined) return Promise.resolve(refusal());
    return Promise.resolve(Response.json({ jsonrpc: "2.0", id: 1, result }));
  });
}

const withoutReceipt = ({ transaction, block }: Answers) =>
  ({ transaction, block, receipt: undefined }) as unknown as Answers;

afterEach(() => {
  mock.restoreAll();
});

test("reads a transfer when only one server still has the receipt", async () => {
  answerWith(succeeded, withoutReceipt(succeeded));
  assert.deepEqual(await readTransfer(HASH, RECIPIENT), {
    status: "succeeded",
    from: "0x40207fdaa6015a765e5be0a7571823f11173eed5",
    to: RECIPIENT,
    amount: 10_000_000_000_000_000_000n,
    block: 141_587_717,
    time: 1_798_282_368,
  });
});

test("reads a transfer that failed", async () => {
  answerWith(failed, withoutReceipt(failed));
  const { status } = await readTransfer(
    failed.transaction.hash,
    "0xed8ed551d3b4ee6ef2fe40b9ca070f90b979e0e0",
  );
  assert.equal(status, "failed");
});

test("finds the transfer to one address among several", () => {
  const read = (to: string) => transferOutcome(several.receipt, several.transaction.hash, to);
  const deposit = "0xf0d70c1f60262859479dfe23bf346d48ecf177d9";
  assert.deepEqual(read(deposit), {
    status: "succeeded",
    from: "0xa193021c1736a92dbfa2c96e679df3540c197003",
    to: deposit,
    amount: 595_000_000_000_000_000n,
  });
  assert.deepEqual(read(RECIPIENT), { status: "unrelated" });
});

test("skips a transfer of zero in someone else's name", () => {
  const [log] = succeeded.receipt.logs;
  assert.ok(log);
  const bait = { ...log, data: `0x${uintWord(0n)}` };
  const receipt = { ...succeeded.receipt, logs: [bait, log] };
  const outcome = transferOutcome(receipt, HASH, RECIPIENT);
  assert.equal(outcome.status === "succeeded" && outcome.amount, 10_000_000_000_000_000_000n);
});

test("tells a transaction that is not mined from an unknown one", async () => {
  const waiting = { ...succeeded, transaction: { ...succeeded.transaction, blockHash: null } };
  answerWith(waiting, null);
  assert.deepEqual(await readTransfer(HASH, RECIPIENT), { status: "not-mined" });
  answerWith({ ...succeeded, transaction: null }, null);
  assert.deepEqual(await readTransfer(HASH, RECIPIENT), { status: "not-found" });
});

test("does not trust one server alone", async () => {
  const [log] = succeeded.receipt.logs;
  assert.ok(log);
  const inflated = { ...log, data: `0x${uintWord(10n ** 21n)}` };
  const [event = "", , recipient = ""] = log.topics;
  const renamed = { ...log, topics: [event, `0x${addressWord(RECIPIENT)}`, recipient] };
  const later = { ...succeeded.block, timestamp: "0x6b2fffff" };
  const cases: [string, Answers | null, Answers | null][] = [
    ["made up", succeeded, null],
    ["unknown to the other", succeeded, { ...succeeded, transaction: null }],
    ["another time", succeeded, withoutReceipt({ ...succeeded, block: later })],
    [
      "another result",
      succeeded,
      { ...succeeded, receipt: { ...succeeded.receipt, status: "0x0" } },
    ],
    [
      "another amount than the call",
      { ...succeeded, receipt: { ...succeeded.receipt, logs: [inflated] } },
      withoutReceipt(succeeded),
    ],
    [
      "another payer than the call",
      { ...succeeded, receipt: { ...succeeded.receipt, logs: [renamed] } },
      withoutReceipt(succeeded),
    ],
    ["no receipt", withoutReceipt(succeeded), withoutReceipt(succeeded)],
    ["no answer", null, null],
  ];
  for (const [name, bnbChain, publicnode] of cases) {
    answerWith(bnbChain, publicnode);
    await assert.rejects(readTransfer(HASH, RECIPIENT), /could not confirm/, name);
  }
});
