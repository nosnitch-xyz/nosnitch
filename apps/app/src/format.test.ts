import assert from "node:assert/strict";
import { test } from "node:test";
import { formatZec } from "./format.ts";

test("formats zatoshi exactly", () => {
  assert.equal(formatZec(0n), "0 ZEC");
  assert.equal(formatZec(1n), "0.00000001 ZEC");
  assert.equal(formatZec(150_000_000n), "1.5 ZEC");
  assert.equal(formatZec(210_458_328_286n), "2,104.58328286 ZEC");
});
