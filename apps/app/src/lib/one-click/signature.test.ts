import assert from "node:assert/strict";
import { test } from "node:test";
import { isSigned, ONE_CLICK_KEY } from "./signature.ts";
// The binding quote that 1Click publishes in the tests of its SDK, signed by its staging key.
import example from "./test-answers/sdk-binding-quote.json" with { type: "json" };

const { request, quote, timestamp, signature, publicKey } = example;
const fields = { ...request, ...quote, timestamp };

test("accepts the official binding quote", () => {
  assert.ok(isSigned(fields, signature, publicKey));
});

test("refuses a changed field, another key, and a damaged signature", () => {
  for (const change of [{ recipient: "0x0" }, { amount: "10001" }, { depositAddress: "bc1q0" }])
    assert.equal(isSigned({ ...fields, ...change }, signature, publicKey), false);
  assert.equal(isSigned(fields, signature, ONE_CLICK_KEY), false);
  for (const damaged of ["", "0OIl", signature.slice(1)])
    assert.equal(isSigned(fields, damaged, publicKey), false);
});
