import assert from "node:assert/strict";
import { test } from "node:test";
import { connectWallet, watchWallet } from "./connect.ts";
import { ACCOUNT, fail, fakeProvider } from "./fake-provider.ts";

test("connects without a second prompt when the wallet is on BNB Chain", async () => {
  const wallet = fakeProvider({
    eth_requestAccounts: () => ["0x40207FDaa6015A765e5be0A7571823F11173EED5"],
  });
  assert.equal(await connectWallet(wallet), ACCOUNT);
  assert.deepEqual(wallet.calls, ["eth_requestAccounts", "eth_chainId", "eth_chainId"]);
});

test("adds BNB Chain when the wallet does not know it", async () => {
  for (const unknownChain of [
    fail(4902),
    fail(-32603, { originalError: { code: 4902 } }), // how MetaMask on phones reports it
  ]) {
    let chain = "0x1";
    let isAdded = false;
    const wallet = fakeProvider({
      eth_chainId: () => chain,
      wallet_switchEthereumChain: () => {
        if (!isAdded) unknownChain();
        chain = "0x38";
        return null;
      },
      wallet_addEthereumChain: () => {
        isAdded = true;
        return null;
      },
    });
    assert.equal(await connectWallet(wallet), ACCOUNT);
    assert.equal(wallet.calls.filter((method) => method === "wallet_addEthereumChain").length, 1);
  }
});

test("tells apart why connecting failed", async () => {
  const onEthereum = { eth_chainId: () => "0x1" };
  const cases = [
    [{ eth_requestAccounts: fail(4001) }, "refused"],
    [{ eth_requestAccounts: fail(-32002) }, "busy"],
    [{ eth_requestAccounts: fail(-32603) }, "failed"],
    [{ eth_requestAccounts: () => [] }, "failed"],
    [{ ...onEthereum, wallet_switchEthereumChain: fail(4001) }, "refused"],
    [{ ...onEthereum, wallet_switchEthereumChain: () => null }, "wrong-chain"],
  ] as const;
  for (const [answers, problem] of cases)
    await assert.rejects(connectWallet(fakeProvider(answers)), { name: "WalletError", problem });
});

test("reports account and chain changes until it is stopped", () => {
  const wallet = fakeProvider({});
  const seen: unknown[] = [];
  const stop = watchWallet(
    wallet,
    (account) => seen.push(account),
    (isOnBnbChain) => seen.push(isOnBnbChain),
  );
  wallet.emit("accountsChanged", [ACCOUNT]);
  wallet.emit("accountsChanged", []);
  wallet.emit("chainChanged", "0x1");
  wallet.emit("chainChanged", "0x38");
  stop();
  wallet.emit("chainChanged", "0x1");
  assert.deepEqual(seen, [ACCOUNT, null, false, true]);
});
