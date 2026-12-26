import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { bech32m } from "@scure/base";
import { orchardAddress, parseAddress } from "./address.ts";
import { jumble } from "./f4jumble.ts";
import { encodePoint, Pallas } from "./pallas.ts";
import vectors from "./test-vectors/unified-address.json" with { type: "json" };

function orchardOf(text: string): Uint8Array | null {
  const address = parseAddress(text);
  assert.ok(address?.kind === "shielded", text);
  return address.orchard;
}

function randomReceiver(): Uint8Array {
  const key = Pallas.BASE.multiplyUnsafe(BigInt(`0x${randomBytes(31).toString("hex")}`));
  return concatBytes(randomBytes(11), encodePoint(key));
}

/** Encodes any items, also ones that ZIP 316 forbids. */
function unifiedAddress(prefix: string, ...items: [typecode: number, item: Uint8Array][]): string {
  const encoded = items.map(([typecode, item]) =>
    concatBytes(Uint8Array.of(typecode, item.length), item),
  );
  const padding = concatBytes(utf8ToBytes(prefix), new Uint8Array(16 - prefix.length));
  const words = bech32m.toWords(jumble(concatBytes(...encoded, padding)));
  return bech32m.encode(prefix, words, false);
}

test("reads the Orchard receiver of the official unified addresses", () => {
  for (const { address, orchard } of vectors) {
    const receiver = orchardOf(` ${address}\n`);
    assert.equal(receiver && bytesToHex(receiver), orchard);
  }
});

test("writes the official addresses that hold only an Orchard receiver", () => {
  const orchardOnly = vectors.slice(3);
  assert.equal(orchardOnly.length, 6);
  for (const { address } of orchardOnly) {
    const receiver = orchardOf(address);
    assert.equal(receiver && orchardAddress(receiver), address);
  }
});

test("reads back every Orchard receiver it wrote", () => {
  for (let i = 0; i < 300; i++) {
    const receiver = randomReceiver();
    assert.deepEqual(orchardOf(orchardAddress(receiver)), receiver);
  }
});

test("follows the rules of ZIP 316 for the items of a unified address", () => {
  const orchard = randomReceiver();
  const [hash, sapling] = [new Uint8Array(20), new Uint8Array(43)];
  assert.equal(unifiedAddress("u", [3, orchard]), orchardAddress(orchard));
  assert.deepEqual(orchardOf(unifiedAddress("u", [0, hash], [2, sapling], [3, orchard])), orchard);
  assert.deepEqual(orchardOf(unifiedAddress("u", [3, orchard], [0xc0, hash])), orchard);

  const expiry = Uint8Array.of(0, 0, 0, 1);
  for (const [reason, text] of Object.entries({
    "expiry date": unifiedAddress("u", [3, orchard], [0xe0, expiry]),
    "unknown item that must be understood": unifiedAddress("u", [3, orchard], [0xfc, expiry]),
    "revision 2": unifiedAddress("zu", [3, orchard]),
    "same type twice": unifiedAddress("u", [3, orchard], [3, orchard]),
    "wrong order": unifiedAddress("u", [3, orchard], [2, sapling]),
    "two transparent receivers": unifiedAddress("u", [0, hash], [1, hash], [3, orchard]),
    "nothing shielded": unifiedAddress("u", [0, hash], [0xc0, sapling]),
    "short receiver": unifiedAddress("u", [3, orchard.subarray(1)]),
    "impossible key": orchardAddress(new Uint8Array(43).fill(0xff)),
  }))
    assert.equal(parseAddress(text), null, reason);
});

test("recognizes a transparent address", () => {
  assert.deepEqual(parseAddress("t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua"), { kind: "transparent" });
});

test("rejects typos and other networks", () => {
  const typo = vectors[0]?.address.replace(/.$/, (last) => (last === "q" ? "p" : "q")) ?? "";
  for (const text of [
    "",
    "u1",
    typo,
    "t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ub",
    "0x55d398326f99059fF775485246999027B3197955",
    "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa",
  ])
    assert.equal(parseAddress(text), null, text);
});
