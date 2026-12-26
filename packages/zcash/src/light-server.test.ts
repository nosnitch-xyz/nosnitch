import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { addressTransactions, latestHeight } from "./light-server.ts";
import { encodeMessage } from "./protobuf.ts";

const SERVER = "https://light.example";

const frame = (type: number, payload: Uint8Array) =>
  concatBytes(Uint8Array.of(type, 0, 0, 0, payload.length), payload);
const trailer = (status: number) => frame(0x80, utf8ToBytes(`grpc-status:${String(status)}\r\n`));

function answer(body: Uint8Array<ArrayBuffer>, headers?: Record<string, string>) {
  mock.method(globalThis, "fetch", () => Promise.resolve(new Response(body, { headers })));
}

afterEach(() => {
  mock.restoreAll();
});

test("reads messages that are followed by a status", async () => {
  answer(concatBytes(frame(0, encodeMessage({ 1: 3_717_528 })), trailer(0)));
  assert.equal(await latestHeight(SERVER), 3_717_528);
});

test("accepts an empty list with the status in the headers", async () => {
  answer(new Uint8Array(), { "grpc-status": "0" });
  assert.deepEqual(await addressTransactions(SERVER, "t1", 1, 2), []);
});

test("rejects errors and answers that were cut off", async () => {
  const transaction = frame(0, encodeMessage({ 1: Uint8Array.of(1), 2: 7 }));
  answer(concatBytes(transaction, trailer(3)));
  await assert.rejects(addressTransactions(SERVER, "t1", 1, 2), /status 3/);
  answer(transaction);
  await assert.rejects(addressTransactions(SERVER, "t1", 1, 2), /status missing/);
  answer(transaction.slice(0, -1));
  await assert.rejects(addressTransactions(SERVER, "t1", 1, 2), RangeError);
});
