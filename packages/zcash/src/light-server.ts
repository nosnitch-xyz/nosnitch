import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { ByteReader } from "./byte-reader.ts";
import { decodeMessage, encodeMessage } from "./protobuf.ts";

export interface MinedTransaction {
  height: number;
  data: Uint8Array;
}

const SERVICE = "cash.z.wallet.sdk.rpc.CompactTxStreamer";
const TIMEOUT_MS = 60_000;
const HEIGHT_TIMEOUT_MS = 10_000;
const DATA_FRAME = 0;

function uint32(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

function readFrames(body: Uint8Array): { messages: Uint8Array[]; trailer: string } {
  const reader = new ByteReader(body);
  const messages: Uint8Array[] = [];
  let trailer = "";
  while (!reader.done) {
    const type = reader.uint(1);
    const length = reader.take(4).reduce((size, byte) => size * 256 + byte, 0);
    const payload = reader.take(length);
    if (type === DATA_FRAME) messages.push(payload);
    else trailer = new TextDecoder().decode(payload);
  }
  return { messages, trailer };
}

/** Calls a light server over gRPC-Web, which works from a browser and from Node.js. */
async function call(
  server: string,
  method: string,
  request: Uint8Array,
  timeout = TIMEOUT_MS,
): Promise<Uint8Array[]> {
  const response = await fetch(`${server}/${SERVICE}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/grpc-web+proto", "X-Grpc-Web": "1" },
    body: concatBytes(Uint8Array.of(DATA_FRAME), uint32(request.length), request),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`${server} answered with HTTP ${String(response.status)}`);

  const { messages, trailer } = readFrames(new Uint8Array(await response.arrayBuffer()));
  // Servers send the status after the data, or in the headers when there is no data. Without a
  // status the answer was cut off, so it must not pass as a complete list.
  const status = /^grpc-status: *(\d+)/m.exec(trailer)?.[1] ?? response.headers.get("grpc-status");
  if (status !== "0") throw new Error(`${server} failed with gRPC status ${status ?? "missing"}`);
  return messages;
}

function toTransaction(message: Uint8Array): MinedTransaction {
  const fields = decodeMessage(message);
  const data = fields.get(1);
  const height = fields.get(2);
  if (!(data instanceof Uint8Array) || typeof height !== "number")
    throw new Error("Light server sent a transaction without data or height");
  return { height, data };
}

/** Returns the height of the newest block. */
export async function latestHeight(server: string): Promise<number> {
  const [block] = await call(server, "GetLatestBlock", new Uint8Array(), HEIGHT_TIMEOUT_MS);
  const height = block && decodeMessage(block).get(1);
  if (typeof height !== "number") throw new Error(`${server} sent no block height`);
  return height;
}

/** Returns the time of a block in seconds since 1970. */
export async function blockTime(server: string, height: number): Promise<number> {
  const [block] = await call(server, "GetBlock", encodeMessage({ 1: height }));
  const time = block && decodeMessage(block).get(5);
  if (typeof time !== "number") throw new Error(`${server} sent no block time`);
  return time;
}

/** Returns every transaction of a transparent address between two heights, both included. */
export async function addressTransactions(
  server: string,
  address: string,
  from: number,
  to: number,
): Promise<MinedTransaction[]> {
  const range = encodeMessage({ 1: encodeMessage({ 1: from }), 2: encodeMessage({ 1: to }) });
  const request = encodeMessage({ 1: utf8ToBytes(address), 2: range });
  const messages = await call(server, "GetTaddressTransactions", request);
  return messages.map(toTransaction);
}
