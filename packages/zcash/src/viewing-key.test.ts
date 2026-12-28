import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { parseAddress } from "./address.ts";
import noirWallet from "./test-vectors/noir-wallet.json" with { type: "json" };
import vectors from "./test-vectors/viewing-keys.json" with { type: "json" };
import { encodeUnified } from "./unified.ts";
import { indexReader, ownsReceiver, parseViewingKey, receiverAt } from "./viewing-key.ts";

function keyOf(text: string) {
  const key = parseViewingKey(text);
  assert.ok(key, text);
  return key;
}

const withOrchard = vectors.filter(({ receivers }) => receivers.length > 0);

test("makes the official addresses from full and incoming viewing keys", () => {
  assert.ok(withOrchard.length > 10);
  for (const { full, incoming, receivers } of withOrchard) {
    const key = keyOf(` ${full}\n`);
    assert.deepEqual(keyOf(incoming), key);
    for (const { index, orchard } of receivers) {
      const receiver = receiverAt(key, BigInt(index));
      assert.equal(bytesToHex(receiver), orchard);
      assert.equal(indexReader(key)(receiver.subarray(0, 11)), BigInt(index));
    }
  }
});

test("fits the key and the addresses that NoirWallet uses in its own tests", () => {
  const key = keyOf(noirWallet.viewingKey);
  for (const text of noirWallet.addresses) {
    const address = parseAddress(text);
    assert.ok(address?.kind === "shielded" && address.orchard);
    assert.equal(ownsReceiver(key, address.orchard), true);
    // The first address of the wallet, so Snitch Check finds payouts to it.
    assert.equal(indexReader(key)(address.orchard.subarray(0, 11)), 0n);
  }
});

test("tells its own receivers from those of another wallet", () => {
  const [mine, other] = withOrchard.map(({ full }) => keyOf(full));
  assert.ok(mine && other);
  const receiver = receiverAt(mine, 2n ** 88n - 1n);
  assert.equal(ownsReceiver(mine, receiver), true);
  assert.equal(ownsReceiver(other, receiver), false);
  // The same diversifier with somebody else's key. A payment to it would be lost.
  receiver.set(receiverAt(other, 0n).subarray(11), 11);
  assert.equal(ownsReceiver(mine, receiver), false);
});

test("rejects keys without an Orchard part, typos and impossible keys", () => {
  const without = vectors.filter(({ receivers }) => receivers.length === 0);
  assert.ok(without.length > 0);
  const full = withOrchard[0]?.full ?? "";
  const zeros = new Uint8Array(96);
  for (const text of [
    ...without.flatMap((vector) => [vector.full, vector.incoming]),
    "",
    "uview1",
    full.slice(0, -1),
    full.replace("uview", "uivk"),
    encodeUnified("uviewtest", 3, zeros),
    encodeUnified("uview", 3, zeros),
    encodeUnified("uview", 3, new Uint8Array(96).fill(0xff)),
    encodeUnified("uivk", 3, zeros.subarray(32)),
    encodeUnified("uivk", 3, hexToBytes("ff".repeat(64))),
  ])
    assert.equal(parseViewingKey(text), null, text);
});
