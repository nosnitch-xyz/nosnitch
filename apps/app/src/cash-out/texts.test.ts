import assert from "node:assert/strict";
import { test } from "node:test";
import { WalletError } from "../lib/bnb-chain/index.ts";
import { OneClickError, type SwapStatus } from "../lib/one-click/index.ts";
import { quote } from "./example-quote.ts";
import { problemText, showUsdt, stageText } from "./texts.ts";

const cashOut = { quote, sendBefore: 0 };

function swap(change: Partial<SwapStatus>): SwapStatus {
  const nothing = { deposited: null, amountIn: null, amountOut: null, refunded: 0n };
  return { status: "SUCCESS", ...nothing, originTxs: [], destinationTxs: [], ...change };
}

test("rounds USDT down", () => {
  assert.equal(showUsdt(398_879_465_625_675_494_460n), "398.87 USDT");
  assert.equal(showUsdt(1_000_999_999_999_999_999_999n), "1,000.99 USDT");
});

test("says how much arrived, and how much came back", () => {
  const done = stageText("done", cashOut, swap({ amountOut: 402n * 10n ** 18n }));
  assert.match(done.title, /402 USDT/);
  assert.match(done.body, /complete/);
  const tooMuch = swap({ amountOut: 1n, refunded: 9_968_000n });
  assert.match(stageText("done", cashOut, tooMuch).body, /0\.09968 ZEC went back/);
  const tooLittle = swap({ deposited: 40_000_000n });
  assert.match(stageText("too-little", cashOut, tooLittle).body, /^0\.4 ZEC of 0\.5 ZEC arrived/);
  const refund = swap({ refunded: 49_968_000n });
  assert.match(stageText("refunded", cashOut, refund).body, /returned 0\.49968 ZEC/);
});

test("names the smallest amount that 1Click takes", () => {
  const answer = '{"message":"Amount is too low for bridge, try at least 87000"}';
  assert.match(problemText(new OneClickError("amount-too-low", answer)), /at least 0\.00087 ZEC/);
  assert.match(problemText(new OneClickError("amount-too-low", "")), /larger/);
  assert.match(problemText(new WalletError("refused")), /declined/);
  assert.match(problemText(new TypeError("x")), /Reload/);
});
