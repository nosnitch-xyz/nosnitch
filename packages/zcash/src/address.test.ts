import assert from "node:assert/strict";
import { test } from "node:test";
import { bytesToHex } from "@noble/hashes/utils.js";
import { parseAddress } from "./address.ts";
import vectors from "./test-vectors/unified-address.json" with { type: "json" };

test("reads the Orchard receiver of the official unified addresses", () => {
  for (const { address, orchard } of vectors) {
    const parsed = parseAddress(` ${address}\n`);
    assert.ok(parsed?.kind === "shielded");
    assert.equal(parsed.orchard && bytesToHex(parsed.orchard), orchard);
  }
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
