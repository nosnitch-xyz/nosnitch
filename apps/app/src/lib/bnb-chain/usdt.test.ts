import assert from "node:assert/strict";
import { test } from "node:test";
import { ACCOUNT, fail, fakeProvider } from "./fake-provider.ts";
import vectors from "./test-vectors/usdt-transfers.json" with { type: "json" };
import { sendUsdt } from "./usdt.ts";

const sent = vectors.succeeded.transaction;
const payment = {
  from: ACCOUNT,
  to: "0x993f3026b59c63b3e519073630d24ede0e0b04c9",
  amount: 10_000_000_000_000_000_000n,
};

const ready = {
  eth_estimateGas: () => "0x8756",
  eth_gasPrice: () => "0x2faf080",
  eth_getBalance: () => "0x3b5dbe572f403f4a",
  eth_sendTransaction: () => sent.hash,
};

test("sends the same call as a real transfer", async () => {
  const wallet = fakeProvider({
    ...ready,
    eth_sendTransaction: (transaction) => {
      const { from, to, input: data } = sent;
      assert.deepEqual(transaction, { from, to, data, value: "0x0", chainId: "0x38" });
      return sent.hash;
    },
  });
  assert.equal(await sendUsdt(wallet, payment), sent.hash);
});

test("does not open the wallet when the transfer cannot work", async () => {
  const other = "0x000000000000000000000000000000000000dead";
  const cases = [
    [{ eth_chainId: () => "0x1" }, "wrong-chain"],
    [{ eth_accounts: () => [other, ACCOUNT] }, "wrong-account"],
    [{ eth_accounts: () => [] }, "wrong-account"],
    [{ eth_estimateGas: fail(3) }, "would-fail"],
    [{ eth_getBalance: () => "0x0" }, "no-fee"],
    [{ eth_getBalance: fail(-32603) }, "failed"],
  ] as const;
  for (const [answers, problem] of cases) {
    const wallet = fakeProvider({ ...ready, ...answers });
    await assert.rejects(sendUsdt(wallet, payment), { problem });
    assert.ok(!wallet.calls.includes("eth_sendTransaction"), problem);
  }
});

test("refuses a malformed address or amount before asking the wallet", async () => {
  const wallet = fakeProvider(ready);
  for (const wrong of [
    { to: "0x993f3026b59c63b3e519073630d24ede0e0b04" },
    { to: "" },
    { amount: 0n },
    { amount: -1n },
    { amount: 1n << 256n },
  ])
    await assert.rejects(sendUsdt(wallet, { ...payment, ...wrong }));
  assert.deepEqual(wallet.calls, []);
});

test("does not call a transfer unsent when the wallet's answer is unclear", async () => {
  const cases = [
    [fail(4001), "refused"],
    [fail(-32002), "unconfirmed"],
    [fail(-32603), "unconfirmed"],
    [() => null, "unconfirmed"],
  ] as const;
  for (const [answer, problem] of cases) {
    const wallet = fakeProvider({ ...ready, eth_sendTransaction: answer });
    await assert.rejects(sendUsdt(wallet, payment), { problem });
  }
});
