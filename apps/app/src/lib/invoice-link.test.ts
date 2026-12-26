import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { orchardAddress, parseAddress } from "@nosnitch/zcash";
import vectors from "../../../../packages/zcash/src/test-vectors/unified-address.json" with {
  type: "json",
};
import {
  addressError,
  amountError,
  decodeInvoice,
  encodeInvoice,
  type Invoice,
  MAX_FROM_LENGTH,
  MAX_NOTE_LENGTH,
  removeHidden,
} from "./invoice-link.ts";

const [walletAddress = "", , noOrchard = ""] = vectors.map((vector) => vector.address);
const parsed = parseAddress(walletAddress);
const address = parsed?.kind === "shielded" && parsed.orchard ? orchardAddress(parsed.orchard) : "";
const invoice: Invoice = {
  address,
  amount: "1250.50",
  created: 1_798_300_000,
  from: "Ana",
  note: "Logo design",
};
const fragment = encodeInvoice(invoice);

/** Makes a link with a correct checksum around any content, as an attacker can. */
function forge(...fields: string[]): string {
  const text = Buffer.from(fields.join("\n"));
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(text));
  const hex = Buffer.concat([text, sum]).toString("hex");
  return "1" + BigInt("0x" + hex).toString(36);
}

function forgeWith(change: Partial<Record<keyof Invoice, string>>): string {
  const { created, address, amount, from, note } = { ...invoice, ...change };
  return forge(String(created), address, amount, from, note);
}

test("reads back what it wrote", () => {
  const invoices: Invoice[] = [
    invoice,
    { ...invoice, from: "", note: "" },
    { ...invoice, from: "Büro Šimić", note: "ロゴ制作 – תשלום 👩🏽‍💻 می‌خواهم" },
    {
      address,
      amount: "100000.00",
      created: 9_999_999_999,
      from: "語".repeat(MAX_FROM_LENGTH),
      note: "語".repeat(MAX_NOTE_LENGTH),
    },
  ];
  for (const each of invoices) {
    assert.deepEqual(decodeInvoice(encodeInvoice(each)), each);
    assert.deepEqual(decodeInvoice(`#${encodeInvoice(each)}`), each);
  }
  assert.equal(forgeWith({}), fragment, "the checksum is a standard CRC-32");
});

test("survives what chat apps and mail clients do to links", () => {
  assert.match(fragment, /^[\da-z]+$/);
  for (const changed of [
    fragment.toUpperCase(),
    ...[".", ")", ">", "*", "_", "%20", "?utm_source=mail", "&fbclid=abc"].map(
      (tail) => fragment + tail,
    ),
  ])
    assert.deepEqual(decodeInvoice(changed), invoice, changed);
});

test("rejects a link with any character changed, missing, or added", () => {
  for (let i = 0; i < fragment.length; i++) {
    const other = fragment[i] === "7" ? "8" : "7";
    const [before, after] = [fragment.slice(0, i), fragment.slice(i + 1)];
    assert.equal(decodeInvoice(before + other + after), null, `changed at ${String(i)}`);
    assert.equal(decodeInvoice(before), null, `cut at ${String(i)}`);
    assert.equal(decodeInvoice(`${before} ${fragment.slice(i)}`), null, `split at ${String(i)}`);
  }
  assert.equal(decodeInvoice(`${fragment}a`), null);
});

test("rejects other versions and things that are not invoices", () => {
  for (const text of [`2${fragment.slice(1)}`, fragment.slice(1), "", "#", "1", "10", "1zzzz", "é"])
    assert.equal(decodeInvoice(text), null, text);
  assert.equal(decodeInvoice(`1${"z".repeat(5_000_000)}`), null);
});

test("rejects a made-up link with fields that are not valid", () => {
  for (const change of [
    { amount: "19.99" },
    { amount: "100000.01" },
    { amount: "1e3" },
    { amount: "-50" },
    { amount: "50.001" },
    { amount: "0050" },
    { amount: "٥٠" },
    { address: noOrchard },
    { address: walletAddress }, // 1Click could pay another part of it than the one we look at
    { address: "t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua" },
    { address: ` ${address}` },
    { address: address.slice(0, -1) },
    { created: "0" },
    { created: "tomorrow" },
    { from: "a".repeat(MAX_FROM_LENGTH + 1) },
    { note: "a".repeat(MAX_NOTE_LENGTH + 1) },
    { note: "one\ntwo" },
    { note: "right to left \u202e" },
    { note: "isolate \u2066" },
    { from: "zero\u200bwidth" },
    { from: "null\0" },
  ])
    assert.equal(decodeInvoice(forgeWith(change)), null, JSON.stringify(change));
  assert.equal(decodeInvoice(forge("only one field")), null);
});

test("keeps markup as plain text", () => {
  const note = `<img src=x onerror="alert(1)">`;
  assert.equal(decodeInvoice(forgeWith({ note }))?.note, note);
});

test("does not write a link that cannot be read back", () => {
  assert.throws(() => encodeInvoice({ ...invoice, amount: "5" }), RangeError);
  assert.throws(() => encodeInvoice({ ...invoice, note: "one\ntwo" }), RangeError);
});

test("removes hidden characters", () => {
  assert.equal(removeHidden("\u202eAna\u200b\r\n\ufeff\ud800"), "Ana");
});

test("says why an address or amount is refused", () => {
  for (const each of [address, walletAddress]) assert.equal(addressError(each), null);
  assert.match(addressError("t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua") ?? "", /transparent/);
  assert.match(addressError(noOrchard) ?? "", /Orchard/);
  assert.match(addressError("u1nope") ?? "", /valid/);
  for (const amount of ["20", "20.5", "100000"]) assert.equal(amountError(amount), null);
  assert.match(amountError("19.99") ?? "", /smallest/);
  assert.match(amountError("100000.01") ?? "", /largest/);
  assert.match(amountError("1,250") ?? "", /decimals/);
});
