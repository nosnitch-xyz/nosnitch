import assert from "node:assert/strict";
import { test } from "node:test";
import { orchardAddress, parseAddress } from "@nosnitch/zcash";
import vectors from "../../../../packages/zcash/src/test-vectors/unified-address.json" with {
  type: "json",
};
import { decodeInvoice, encodeInvoice, MAX_FROM_LENGTH, MAX_NOTE_LENGTH } from "./invoice-link.ts";
import { readFields, writeFields } from "./link-fields.ts";
import { decodeReceipt, encodeReceipt, type Receipt } from "./receipt-link.ts";

const [address = "", otherAddress = ""] = vectors.map((vector) => {
  const parsed = parseAddress(vector.address);
  return parsed?.kind === "shielded" && parsed.orchard ? orchardAddress(parsed.orchard) : "";
});

/** As long as a real stored quote. */
const quoteFor = (recipient: string) =>
  `USDT~${"5".repeat(88)}~1250500000000000000000~${recipient}~0x${"a".repeat(40)}` +
  `~1250.5~1250.4375~253412345~2.53412345~1247.8123~250878222~0x${"b".repeat(40)}` +
  "~2026-12-30T12:00:00.000Z~2026-12-30T12:00:00.000Z~150~2700000000000000~100000~2026-12-27T11:30:00.000Z";

const receipt: Receipt = {
  invoice: { address, amount: "1250.50", created: 1_798_300_000, from: "Ana", note: "Logo design" },
  quote: quoteFor(address),
  transfer: `0x${"c5".repeat(32)}`,
  height: 3_600_000,
};
const fragment = encodeReceipt(receipt);

test("reads back what it wrote", () => {
  const longest: Receipt = {
    ...receipt,
    invoice: {
      address: otherAddress,
      amount: "100000.00",
      created: 9_999_999_999,
      from: "語".repeat(MAX_FROM_LENGTH),
      note: "語".repeat(MAX_NOTE_LENGTH),
    },
    quote: quoteFor(otherAddress),
  };
  // The page has to be able to show that a quote is for another address.
  const mismatched = { ...receipt, quote: quoteFor(otherAddress) };
  for (const each of [receipt, longest, mismatched])
    assert.deepEqual(decodeReceipt(`#${encodeReceipt(each)}`), each);
});

test("stays short, and safe in chat apps", () => {
  assert.match(fragment, /^[\da-z]+$/);
  assert.ok(fragment.length < 1500, `${String(fragment.length)} characters`);
  assert.deepEqual(decodeReceipt(`${fragment.toUpperCase()}?utm_source=mail`), receipt);
});

test("rejects a damaged link and an invoice link", () => {
  for (const text of ["", "#", fragment.slice(0, -1), `${fragment}a`, `2${fragment.slice(1)}`])
    assert.equal(decodeReceipt(text), null, text);
  assert.equal(decodeReceipt(encodeInvoice(receipt.invoice)), null);
  assert.equal(decodeInvoice(fragment), null);
});

test("rejects a made-up link with fields that are not valid", () => {
  const fields = readFields(fragment);
  const [amount, transfer, height, quote] = [2, 5, 6, 7];
  for (const [index, value] of [
    [amount, "5"],
    [transfer, "0xabc"],
    [transfer, `${receipt.transfer}/../`],
    [height, "0"],
    [height, "3600000.5"],
    [quote, "a quote with spaces"],
  ] as const)
    assert.equal(decodeReceipt(writeFields(fields.with(index, value))), null, value);
  assert.equal(decodeReceipt(writeFields(fields.slice(0, quote))), null, "no quote");
});

test("does not write a link that cannot be read back", () => {
  for (const change of [{ transfer: "0x" }, { height: 0 }, { quote: "" }, { quote: "a\nb" }])
    assert.throws(() => encodeReceipt({ ...receipt, ...change }), RangeError);
});
