import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { base58 } from "@scure/base";
import { isBadPrice, openQuote, previewSwap, quoteSwap, type Swap } from "./quote.ts";
// Answers of the live API to dry requests, captured on 26 December 2026.
import previews from "./test-answers/previews.json" with { type: "json" };
import example from "./test-answers/sdk-binding-quote.json" with { type: "json" };

const MINUTE = 60_000;

const invoice: Swap = {
  from: "USDT",
  amount: 20n * 10n ** 18n,
  recipient: previews.pay.quoteRequest.recipient,
  refundTo: previews.pay.quoteRequest.refundTo,
};
const cashOut: Swap = {
  from: "ZEC",
  amount: 10_000_000n,
  recipient: previews.cashOut.quoteRequest.recipient,
  refundTo: previews.cashOut.quoteRequest.refundTo,
};

type Request = Record<string, unknown>;

/** Answers every request with what `respond` makes of its body. */
function serve(respond: (request: Request) => unknown) {
  mock.method(globalThis, "fetch", (_url: string, { body }: { body: string }) =>
    Promise.resolve(Response.json(respond(JSON.parse(body) as Request), { status: 201 })),
  );
}

/** Goes back to the moment of a captured request, because its deadline is signed. */
function replay(answer: (typeof previews)["pay"]) {
  const now = Date.parse(answer.quoteRequest.deadline) - 30 * MINUTE;
  mock.timers.reset();
  mock.timers.enable({ apis: ["Date"], now });
  serve(() => answer);
}

// No binding quote was requested from the live API: it would create a real deposit address. These
// answers have the fields of the official example, and a key made here signs them.
const { secretKey, publicKey } = ed25519.keygen();
const testKey = base58.encode(publicKey);
const EVM_DEPOSIT = "0x76b4c56085ED136a8744D52bE956396624a730E8";
const ZEC_DEPOSIT = "t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua";

function bindingAnswer(request: Request, change: Request = {}) {
  const deadline = new Date(Date.parse(String(request.deadline)) + 3 * 24 * 60 * MINUTE);
  const quote = {
    ...example.quote,
    amountIn: request.amount,
    minAmountIn: request.amount,
    depositAddress: EVM_DEPOSIT,
    timeEstimate: 150,
    deadline: deadline.toISOString(),
    timeWhenInactive: deadline.toISOString(),
    ...change,
  };
  const timestamp = new Date().toISOString();
  const fields: Request = { ...request, ...quote, timestamp };
  const json = JSON.stringify(
    fields,
    Object.keys(fields).sort((a, b) => (a < b ? -1 : 1)),
  );
  const message = utf8ToBytes(base58.encode(sha256(utf8ToBytes(json))));
  const signature = `ed25519:${base58.encode(ed25519.sign(message, secretKey))}`;
  return { quote, quoteRequest: request, signature, timestamp };
}

afterEach(() => {
  mock.restoreAll();
  mock.timers.reset();
});

test("accepts real previews in both directions", async () => {
  replay(previews.pay);
  assert.deepEqual(await previewSwap(invoice), {
    amountOut: 2_427_821n,
    minAmountOut: 2_403_542n,
    seconds: 150,
    valueKept: 19.6282044387 / 19.98492,
  });
  replay(previews.cashOut);
  assert.equal((await previewSwap(cashOut)).amountOut, 80_578_937_872_637_960_186n);
});

test("tells a normal price from one with a fee for somebody else", async () => {
  for (const each of ["pay", "cashOut"] as const) {
    replay(previews[each]);
    assert.equal(isBadPrice(await previewSwap(each === "pay" ? invoice : cashOut)), false);
  }
  // 945 of 999 dollars is what a real quote with the highest fee of 5% paid out.
  assert.equal(isBadPrice({ valueKept: 945 / 999 }), true);
});

test("refuses a genuine preview of another request, and a changed price", async () => {
  replay(previews.pay);
  for (const other of [
    { ...invoice, recipient: ZEC_DEPOSIT },
    { ...invoice, refundTo: EVM_DEPOSIT },
    { ...invoice, amount: invoice.amount + 1n },
    cashOut,
  ])
    await assert.rejects(previewSwap(other), { problem: "unverified" });

  const { quote } = previews.pay;
  replay({ ...previews.pay, quote: { ...quote, amountOut: "2427822" } });
  await assert.rejects(previewSwap(invoice), { problem: "unverified" });
});

test("returns a binding quote that can be stored and opened again", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 11, 27) });
  serve(bindingAnswer);
  const { sendBefore, refundStart, ...quote } = await quoteSwap(invoice, testKey);
  assert.deepEqual(quote, {
    ...invoice,
    amountOut: 5_931_560n,
    minAmountOut: 5_872_244n,
    seconds: 150,
    valueKept: 5.92517170988 / 6.2376,
    depositAddress: EVM_DEPOSIT,
    stored: quote.stored,
  });
  // 30 minutes, minus the swap itself and the time to be mined
  assert.equal(sendBefore - Date.now(), 22.5 * MINUTE);
  assert.equal(refundStart - Date.now(), 30 * MINUTE);
  assert.deepEqual(openQuote(quote.stored, testKey), quote);
  assert.equal(quote.stored, encodeURIComponent(quote.stored).replaceAll("%3A", ":"));

  serve((request) => bindingAnswer(request, { depositAddress: ZEC_DEPOSIT }));
  assert.equal((await quoteSwap(cashOut, testKey)).depositAddress, ZEC_DEPOSIT);
});

test("refuses a stored quote if any part of it changed", async () => {
  serve(bindingAnswer);
  const { stored } = await quoteSwap(invoice, testKey);
  const parts = stored.split("~");
  for (const [i, part] of parts.entries()) {
    const changed = part.replace(/.$/, (last) => (last === "1" ? "2" : "1"));
    assert.equal(openQuote(parts.with(i, changed).join("~"), testKey), null, part);
  }
  for (const text of ["", "USDT", `${stored}~`, stored.replace("USDT", "ZEC")])
    assert.equal(openQuote(text, testKey), null);
  assert.equal(openQuote(stored), null, "signed by another key");
});

test("refuses a signed binding quote that is not what we asked for", async () => {
  const swapped = [{ recipient: ZEC_DEPOSIT }, { refundTo: EVM_DEPOSIT }, { amount: "1" }];
  for (const change of [...swapped, { slippageTolerance: 5000 }, { recipientType: "INTENTS" }]) {
    serve((request) => bindingAnswer({ ...request, ...change }));
    await assert.rejects(quoteSwap(invoice, testKey), { problem: "unverified" });
  }
  for (const change of [
    { amountIn: "1" },
    { depositAddress: ZEC_DEPOSIT },
    { depositAddress: undefined },
    { depositMemo: "7" },
    { deadline: new Date().toISOString() },
  ]) {
    serve((request) => bindingAnswer(request, change));
    await assert.rejects(quoteSwap(invoice, testKey), { problem: "unverified" });
  }
});

test("refuses a changed deposit address in the answer", async () => {
  serve((request) => {
    const answer = bindingAnswer(request);
    return { ...answer, quote: { ...answer.quote, depositAddress: `0x${"1".repeat(40)}` } };
  });
  await assert.rejects(quoteSwap(invoice, testKey), { problem: "unverified" });
});
