import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { chainHeight } from "./bridge.ts";
import { encodeMessage } from "./protobuf.ts";

/** Answers with one height per server, in the order of the requests. Null means that it is down. */
function serve(...heights: (number | null)[]) {
  mock.method(globalThis, "fetch", () => {
    const height = heights.shift();
    if (typeof height !== "number") return Promise.reject(new Error("down"));
    const message = encodeMessage({ 1: height });
    const status = utf8ToBytes("grpc-status:0\r\n");
    return Promise.resolve(
      new Response(
        concatBytes(
          Uint8Array.of(0, 0, 0, 0, message.length),
          message,
          Uint8Array.of(0x80, 0, 0, 0, status.length),
          status,
        ),
      ),
    );
  });
}

afterEach(() => {
  mock.restoreAll();
});

test("takes the highest height, because a server can be stuck or down", async () => {
  serve(3_700_000, 3_700_400);
  assert.equal(await chainHeight(), 3_700_400);
  serve(null, 3_700_400);
  assert.equal(await chainHeight(), 3_700_400);
  serve(null, null);
  await assert.rejects(chainHeight());
});
