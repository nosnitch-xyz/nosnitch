import assert from "node:assert/strict";
import { test } from "node:test";
import { formatUsdt, parseUsdt } from "./amount.ts";

test("reads and writes amounts exactly", () => {
  const amounts: [string, bigint][] = [
    ["0", 0n],
    ["0.000000000000000001", 1n],
    ["12.5", 12_500_000_000_000_000_000n],
    ["100", 100_000_000_000_000_000_000n],
    ["9007199254740993.000000000000000001", 9_007_199_254_740_993_000_000_000_000_000_001n],
  ];
  for (const [text, amount] of amounts) {
    assert.equal(parseUsdt(text), amount);
    assert.equal(formatUsdt(amount), text);
  }
  assert.equal(parseUsdt("1.50"), parseUsdt("1.5"));
});

test("refuses everything that is not a plain decimal number", () => {
  const texts = ["", ".", "1.", ".5", "-1", "+1", "1e3", "0x10", "1,000", "1 000", "1_000", " 1"];
  for (const text of [...texts, "1\n", "١", "NaN", "0.0000000000000000001"])
    assert.equal(parseUsdt(text), null, text);
  assert.throws(() => formatUsdt(-1n), RangeError);
});
