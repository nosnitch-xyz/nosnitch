import assert from "node:assert/strict";
import { test } from "node:test";
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { type MinedPayout, parseAddress } from "@nosnitch/zcash";
import { base58 } from "@scure/base";
import vectors from "../../../../packages/zcash/src/test-vectors/unified-address.json" with {
  type: "json",
};
import { openQuote, type SwapStatus } from "../lib/one-click/index.ts";
import type { Receipt } from "../lib/receipt-link.ts";
import { type Facts, judge, type SentUsdt, verdictOf } from "./judge.ts";
import { rangeAround } from "./payouts-around.ts";

const [address = "", otherAddress = ""] = vectors.map((vector) => vector.address);
const DEPOSIT = `0x${"b0".repeat(20)}`;
const PAYER = `0x${"a0".repeat(20)}`;
const USDT = 10n ** 18n;
const MINUTE = 60;
const SENT_AT = 1_798_300_000;
const HEIGHT = 3_600_123;

// 1Click's key is secret, so a key made here signs the quotes.
const { secretKey, publicKey } = ed25519.keygen();
const testKey = base58.encode(publicKey);

/** Signs a quote like 1Click does, and stores it like `quoteSwap` does. */
function signQuote(change: Record<string, string> = {}): string {
  const fields: Record<string, string> = {
    amount: (1250n * USDT).toString(),
    recipient: address,
    refundTo: PAYER,
    amountInFormatted: "1250.0",
    amountInUsd: "1249.9",
    amountOut: "250000000",
    amountOutFormatted: "2.5",
    amountOutUsd: "1247.8",
    minAmountOut: "247500000",
    depositAddress: DEPOSIT,
    deadline: "2026-12-30T12:00:00.000Z",
    timeWhenInactive: "2026-12-30T12:00:00.000Z",
    timeEstimate: "150",
    refundFee: "2700000000000000",
    withdrawFee: "100000",
    timestamp: "2026-12-27T11:30:00.000Z",
    ...change,
  };
  const signed: Record<string, unknown> = {
    ...fields,
    amountIn: fields.amount,
    minAmountIn: fields.amount,
    timeEstimate: Number(fields.timeEstimate),
    dry: false,
    swapType: "EXACT_INPUT",
    slippageTolerance: 100,
    originAsset: "nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near",
    depositType: "ORIGIN_CHAIN",
    destinationAsset: "nep141:zec.omft.near",
    refundType: "ORIGIN_CHAIN",
    recipientType: "DESTINATION_CHAIN",
  };
  const keys = Object.keys(signed).sort((a, b) => (a < b ? -1 : 1));
  const message = utf8ToBytes(base58.encode(sha256(utf8ToBytes(JSON.stringify(signed, keys)))));
  const signature = base58.encode(ed25519.sign(message, secretKey));
  return ["USDT", signature, ...Object.values(fields)].join("~");
}

const receipt: Receipt = {
  invoice: { address, amount: "1250.00", created: SENT_AT - 3600, from: "Ana", note: "Logo" },
  quote: signQuote(),
  transfer: `0x${"c5".repeat(32)}`,
  height: HEIGHT,
};
const sent: SentUsdt & { status: "succeeded"; block: number } = {
  status: "succeeded",
  from: PAYER,
  to: DEPOSIT,
  amount: 1250n * USDT,
  block: 1,
  time: SENT_AT,
};

function swap(status: Exclude<SwapStatus["status"], "NOT_FOUND">): SwapStatus {
  const amounts = { deposited: null, amountIn: null, amountOut: null, refunded: null };
  return { status, ...amounts, originTxs: [], destinationTxs: [] };
}

function payoutTo(to: string, change: Partial<MinedPayout> = {}): MinedPayout {
  const parsed = parseAddress(to);
  assert.ok(parsed?.kind === "shielded" && parsed.orchard);
  const time = SENT_AT + 3 * MINUTE;
  return { receiver: parsed.orchard, zatoshi: 250_000_000n, height: HEIGHT, time, ...change };
}

function check(changes: { receipt?: Partial<Receipt>; facts?: Partial<Facts> } = {}) {
  const claimed = { ...receipt, ...changes.receipt };
  const quote = openQuote(claimed.quote, testKey);
  const payouts = [payoutTo(otherAddress), payoutTo(address)];
  const facts = { quote, transfer: sent, swap: swap("SUCCESS"), payouts, ...changes.facts };
  const checks = judge(claimed, facts);
  return { ...checks, verdict: verdictOf(checks) };
}

test("accepts a receipt when all three facts fit", () => {
  const { quote, transfer, payout, verdict } = check();
  assert.equal(verdict, "paid");
  assert.ok(quote.status === "passed" && quote.fact.depositAddress === DEPOSIT);
  assert.ok(transfer.status === "passed" && transfer.fact.amount === 1250n * USDT);
  assert.ok(payout.status === "passed" && payout.fact.zatoshi === 250_000_000n);
});

test("accepts another sender, too much USDT, and a payout that moved a bit", () => {
  for (const facts of [
    { transfer: { ...sent, from: `0x${"d0".repeat(20)}` } },
    { transfer: { ...sent, amount: 2000n * USDT } },
    { payouts: [payoutTo(address, { time: SENT_AT - 10 * MINUTE })] },
    { payouts: [payoutTo(address, { height: HEIGHT + 1 })] }, // Zcash replaced the block
  ])
    assert.equal(check({ facts }).verdict, "paid");
});

test("rejects a quote that is changed, or for another invoice, and looks no further", () => {
  const smaller = signQuote({ amount: (20n * USDT).toString() });
  const { invoice } = receipt;
  for (const [change, reason] of [
    [{ quote: receipt.quote.replace("1249.9", "1249.8") }, /signature/],
    [{ quote: receipt.quote.replace(address, otherAddress) }, /signature/],
    [{ quote: signQuote({ recipient: otherAddress }) }, /another ZEC address/],
    [{ invoice: { ...invoice, address: otherAddress } }, /another ZEC address/],
    [{ quote: signQuote({ amountOutUsd: "1190.0" }) }, /only 95% of the value/],
    [{ quote: smaller }, /for 20 USDT, but the invoice says 1250.00 USDT/],
    [{ invoice: { ...invoice, amount: "1250.01" } }, /for 1250 USDT/],
  ] as const) {
    const { quote, transfer, payout, verdict } = check({ receipt: change });
    assert.ok(quote.status === "failed");
    assert.match(quote.reason, reason);
    assert.deepEqual([transfer.status, payout.status, verdict], ["skipped", "skipped", "failed"]);
  }
});

test("rejects a transfer that did not pay this quote", () => {
  for (const [transfer, reason] of [
    [{ status: "not-found" }, /doesn’t know/],
    [{ status: "not-mined" }, /isn’t part of BNB Chain yet/],
    [{ status: "failed", block: 1, time: SENT_AT }, /failed/],
    [{ status: "unrelated", block: 1, time: SENT_AT }, /no USDT to the deposit address/],
    [{ ...sent, amount: 1250n * USDT - 1n }, /^Only 1249\.9+ of 1250 USDT/],
    [{ ...sent, time: SENT_AT - 30 * 60 * MINUTE }, /before this invoice was made/],
  ] as const) {
    const checks = check({ facts: { transfer } });
    assert.ok(checks.transfer.status === "failed");
    assert.match(checks.transfer.reason, reason);
    assert.equal(checks.verdict, "failed");
  }
});

test("rejects a payout that does not belong to this payment", () => {
  for (const [payouts, reason] of [
    [[], /no payout/],
    [[payoutTo(otherAddress)], /no payout/],
    [[payoutTo(address, { height: HEIGHT + 11 })], /no payout/],
    [[payoutTo(address, { zatoshi: 247_499_999n })], /^Only 2.47499999 ZEC arrived.*2.475 ZEC/],
    [[payoutTo(address, { time: SENT_AT - 20 * MINUTE })], /before the USDT was sent/],
    [[payoutTo(address, { time: SENT_AT + 25 * 60 * MINUTE })], /more than a day after/],
  ] as const) {
    const checks = check({ facts: { payouts: [...payouts] } });
    assert.ok(checks.payout.status === "failed");
    assert.match(checks.payout.reason, reason);
    assert.equal(checks.verdict, "failed");
  }
});

test("rejects a real payout when 1Click did not finish this swap", () => {
  for (const [status, reason] of [
    ["REFUNDED", /sent the USDT back/],
    ["FAILED", /failed/],
    ["PROCESSING", /hasn’t finished/],
    ["PENDING_DEPOSIT", /hasn’t finished/],
  ] as const) {
    const { payout, verdict } = check({ facts: { swap: swap(status) } });
    assert.ok(payout.status === "failed");
    assert.match(payout.reason, reason);
    assert.equal(verdict, "failed");
  }
});

test("finds the right payout when a block has two to the same address", () => {
  const small = payoutTo(address, { zatoshi: 1n });
  assert.equal(check({ facts: { payouts: [small, payoutTo(address)] } }).verdict, "paid");
});

test("never says paid or failed while an answer is missing", () => {
  for (const [facts, statuses, verdict] of [
    [{ transfer: "reading", payouts: "reading" }, ["reading", "reading"], "reading"],
    [{ transfer: "reading" }, ["reading", "reading"], "reading"],
    [{ payouts: "reading" }, ["passed", "reading"], "reading"],
    [{ transfer: "unavailable" }, ["unavailable", "passed"], "unfinished"],
    [{ swap: "reading" }, ["passed", "reading"], "reading"],
    [{ swap: "unavailable" }, ["passed", "unavailable"], "unfinished"],
    [{ swap: { status: "NOT_FOUND" } }, ["passed", "unavailable"], "unfinished"],
    [{ payouts: "unavailable" }, ["passed", "unavailable"], "unfinished"],
    [{ transfer: { status: "not-found" }, payouts: "reading" }, ["failed", "reading"], "failed"],
  ] as const) {
    const checks = check({ facts });
    assert.deepEqual([checks.transfer.status, checks.payout.status], statuses);
    assert.equal(checks.verdict, verdict);
  }
});

test("asks for the same blocks for every payout in a part of the chain", () => {
  const tip = 1130;
  assert.deepEqual(rangeAround(500, tip), { from: 500, to: 749 });
  assert.deepEqual(rangeAround(749, tip), { from: 500, to: 749 });
  for (const height of [750, 999, 1000, tip])
    assert.deepEqual(rangeAround(height, tip), { from: 750, to: tip });
  // Also at every edge: the payout is inside, and never in a range that is short enough to tell.
  for (let last = 2000; last < 2600; last++)
    for (let height = 1000; height <= last; height++) {
      const { from, to } = rangeAround(height, last);
      const others = [from, to].map((other) => rangeAround(other, last));
      assert.ok(from <= height && height <= to && to <= last && to - from >= 249);
      assert.deepEqual(others, [
        { from, to },
        { from, to },
      ]);
    }
});
