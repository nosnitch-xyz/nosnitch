import assert from "node:assert/strict";
import { test } from "node:test";
import { addressKind } from "./index.ts";

test("addressKind tells shielded from transparent mainnet addresses", () => {
  assert.equal(addressKind("t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua"), "transparent");
  assert.equal(addressKind(` u1${"q".repeat(104)}\n`), "shielded");
  assert.equal(addressKind(`zs1${"q".repeat(75)}`), "shielded");
});

test("addressKind rejects everything else", () => {
  for (const value of [
    "",
    "u1",
    "0x55d398326f99059fF775485246999027B3197955",
    "utest1qqq",
    "t1short",
  ])
    assert.equal(addressKind(value), "unknown", value);
});
