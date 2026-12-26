import assert from "node:assert/strict";
import { test } from "node:test";
import { parseZec, paymentRequest, plainZec, recipientError, refundError } from "./fields.ts";

const T_ADDRESS = "t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua";

test("reads amounts of ZEC exactly", () => {
  const amounts: [string, bigint | null][] = [
    ["0.25", 25_000_000n],
    [" 12 ", 1_200_000_000n],
    ["0.00000001", 1n],
    ["1,5", 150_000_000n],
    ["0,125", 12_500_000n],
    ["1,000", null],
    ["1,000.5", null],
    ["0.000000001", null],
    ["0.0", null],
    ["-1", null],
    ["1e3", null],
    [".5", null],
    ["", null],
  ];
  for (const [text, zatoshi] of amounts) assert.equal(parseZec(text), zatoshi, text);
});

test("writes a ZIP 321 payment request", () => {
  assert.equal(paymentRequest(T_ADDRESS, 50_000_000n), `zcash:${T_ADDRESS}?amount=0.5`);
  assert.equal(plainZec(1n), "0.00000001");
  assert.equal(plainZec(100_000_000_000n), "1000");
  assert.equal(plainZec(1_010_000_000n), "10.1");
});

test("accepts the addresses of EIP-55, and finds a wrong letter case", () => {
  for (const address of [
    "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
    "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
    "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
    "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb",
    "0x52908400098527886E0F7030069857D2E4169EE7",
    "0xde709f2102306220921060314715629080e2fb77",
  ])
    assert.equal(recipientError(address), null, address);
  assert.match(recipientError("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1Beaed") ?? "", /typo/);
});

test("refuses BNB Chain addresses that nobody controls, and other text", () => {
  for (const address of [
    `0x${"0".repeat(40)}`,
    "0x55d398326f99059fF775485246999027B3197955",
    "0x55d398326f99059ff775485246999027b3197955",
  ])
    assert.match(recipientError(address) ?? "", /Nobody/, address);
  for (const text of ["", "0x1234", T_ADDRESS, "0".repeat(42)])
    assert.ok(recipientError(text), text);
});

test("takes a refund address only if 1Click can pay it", () => {
  assert.equal(refundError(T_ADDRESS), null);
  // Both are official test vectors: a Sapling address, and a typo in a transparent one.
  const sapling = "zs1z7rejlpsa98s2rrrfkwmaxu53e4ue0ulcrw0h4x5g8jl04tak0d3mm47vdtahatqrlkngh9slya";
  assert.match(refundError(sapling) ?? "", /u1/);
  assert.match(refundError("t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ub") ?? "", /valid/);
  assert.ok(refundError(""));
});
