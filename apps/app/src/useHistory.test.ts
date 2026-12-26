import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { emptyHistory } from "@nosnitch/zcash";
import { addNewestBlocks } from "./useHistory.ts";

afterEach(() => {
  mock.restoreAll();
});

test("does not call a search complete when the light servers are behind the file", async () => {
  // A light server's answer for block 1: one message, and the status in the headers.
  const answer = Uint8Array.of(0, 0, 0, 0, 2, 0x08, 1);
  mock.method(globalThis, "fetch", () =>
    Promise.resolve(new Response(answer, { headers: { "grpc-status": "0" } })),
  );
  await assert.rejects(addNewestBlocks(emptyHistory(3_467_876)), /behind/);
});
