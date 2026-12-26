import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { callOneClick, OneClickError } from "./client.ts";
import refusals from "./test-answers/refusals.json" with { type: "json" };

function answer(status: number, body: unknown) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  mock.method(globalThis, "fetch", () => Promise.resolve(new Response(text, { status })));
}

async function refusal(): Promise<OneClickError> {
  const error: unknown = await callOneClick("quote", {}).catch((reason: unknown) => reason);
  assert.ok(error instanceof OneClickError);
  return error;
}

afterEach(() => {
  mock.restoreAll();
});

test("tells real refusals apart and keeps the answer for support", async () => {
  for (const [problem, body] of Object.entries(refusals)) {
    answer(400, body);
    const error = await refusal();
    assert.equal(error.problem, problem);
    assert.equal(error.message, JSON.stringify(body));
  }
});

test("reads the smallest amount from a refusal", async () => {
  answer(400, refusals["amount-too-low"]);
  assert.equal((await refusal()).minimum, 1_084_470_022_345_773_851n);
  answer(400, { message: "Temporary swap limits: minimum swap amount is $100" }); // from the docs
  const { problem, minimum } = await refusal();
  assert.deepEqual({ problem, minimum }, { problem: "amount-too-low", minimum: null });
});

test("names a limit, an outage, and an answer that is not from 1Click", async () => {
  for (const [status, problem] of [
    [429, "rate-limited"],
    [502, "unreachable"],
    [200, "unexpected"],
  ] as const) {
    answer(status, "<html></html>");
    assert.equal((await refusal()).problem, problem);
  }
  mock.method(globalThis, "fetch", () => Promise.reject(new TypeError("Failed to fetch")));
  assert.equal((await refusal()).problem, "unreachable");
});
