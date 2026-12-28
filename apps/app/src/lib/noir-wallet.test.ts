import assert from "node:assert/strict";
import { test } from "node:test";
import { newReceiver, orchardAddress, parseViewingKey } from "@nosnitch/zcash";
import viewingKeys from "../../../../packages/zcash/src/test-vectors/viewing-keys.json" with {
  type: "json",
};
import { fakeProvider } from "./bnb-chain/fake-provider.ts";
import {
  connectNoirWallet,
  hasNoirWallet,
  requestViewingKey,
  sendWithNoirWallet,
  subscribeToNoirWallet,
} from "./noir-wallet.ts";

const ACCOUNT = { transparent: "t1", shielded: "u1abc", accounts: [] };
const TO = "t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua";

function install(answers: Parameters<typeof fakeProvider>[0]) {
  const zcash = fakeProvider(answers);
  const page = Object.assign(new EventTarget(), { noirwallet: { isNoirWallet: true, zcash } });
  Object.assign(globalThis, { window: page });
  return zcash;
}

/** NoirWallet 2.3.1 reports every Zcash problem like this. */
function fail(message: string, code = -32603) {
  return () => {
    throw Object.assign(new Error(message), { code });
  };
}

test("finds the wallet, also when it comes late", () => {
  const page = new EventTarget();
  Object.assign(globalThis, { window: page });
  let changes = 0;
  const stop = subscribeToNoirWallet(() => {
    changes += 1;
  });
  assert.equal(hasNoirWallet(), false);
  Object.assign(page, { noirwallet: { zcash: fakeProvider({}) } });
  page.dispatchEvent(new Event("noirwallet#initialized"));
  stop();
  assert.deepEqual([hasNoirWallet(), changes], [true, 1]);

  for (const noirwallet of [null, "wallet", {}, { zcash: { request: 1 } }]) {
    Object.assign(page, { noirwallet });
    assert.equal(hasNoirWallet(), false);
  }
});

test("opens the wallet only if this site is not connected yet", async () => {
  const connected = install({ zcash_getAccounts: () => ACCOUNT });
  assert.equal(await connectNoirWallet(), "u1abc");
  assert.deepEqual(connected.calls, ["zcash_getAccounts"]);

  const unknown = install({
    zcash_getAccounts: () => null,
    zcash_requestAccounts: () => ACCOUNT,
  });
  assert.equal(await connectNoirWallet(), "u1abc");
  assert.deepEqual(unknown.calls, ["zcash_getAccounts", "zcash_requestAccounts"]);
});

test("reports a declined connection and a useless answer", async () => {
  install({
    zcash_getAccounts: () => null,
    zcash_requestAccounts: fail("User rejected the request"),
  });
  await assert.rejects(connectNoirWallet(), { problem: "refused" });
  for (const answer of [{}, { shielded: 7 }, "u1abc"]) {
    install({ zcash_getAccounts: () => answer });
    await assert.rejects(connectNoirWallet(), { problem: "failed" });
  }
});

test("sends from the shielded balance", async () => {
  const asked: unknown[] = [];
  install({
    zcash_sendTransaction: (payment) => {
      asked.push(payment);
      return "ab".repeat(32);
    },
  });
  await sendWithNoirWallet(TO, "0.5");
  assert.deepEqual(asked, [{ to: TO, amount: "0.5", fundingSource: "shielded" }]);
});

test("calls a payment declined only if the wallet says so", async () => {
  for (const declined of [
    fail("User rejected the transaction"),
    fail("User cancelled the unlock request."),
    fail("No", 4001),
    fail("No", 5000),
  ]) {
    install({ zcash_sendTransaction: declined });
    await assert.rejects(sendWithNoirWallet(TO, "1"), { problem: "refused" });
  }
  for (const unclear of [
    fail("Noir Wallet request timed out.", 4900),
    fail("Transaction status is not available yet. Check Activity before trying again."),
    // Closing the window of a hardware wallet does not prove that nothing was sent.
    fail("User cancelled the transaction"),
    () => undefined,
    () => "sent",
  ]) {
    install({ zcash_sendTransaction: unclear });
    await assert.rejects(sendWithNoirWallet(TO, "1"), { problem: "unconfirmed" });
  }
});

test("takes a viewing key only if it belongs to the address in the wallet", async () => {
  const [mine, other] = [viewingKeys[0]?.full ?? "", viewingKeys[5]?.full ?? ""];
  const key = parseViewingKey(mine);
  assert.ok(key);
  const shielded = orchardAddress(newReceiver(key));
  const answer = (viewingKey: unknown, address = shielded) =>
    install({
      zcash_getAccounts: () => ({ shielded: address }),
      zcash_exportViewingKey: () => viewingKey,
    });
  answer(mine);
  assert.deepEqual(await requestViewingKey(), key);
  for (const wrong of [other, "uview1", null]) {
    answer(wrong);
    await assert.rejects(requestViewingKey(), { problem: "failed" });
  }
  answer(mine, TO);
  await assert.rejects(requestViewingKey(), { problem: "failed" });

  install({
    zcash_getAccounts: () => ({ shielded }),
    zcash_exportViewingKey: fail("User rejected the viewing key request"),
  });
  await assert.rejects(requestViewingKey(), { problem: "refused" });
});
