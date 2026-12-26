import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { fakeProvider } from "../lib/bnb-chain/fake-provider.ts";
import {
  type CashOut,
  forgetCashOut,
  getSaved,
  isFinal,
  NotSavedError,
  payWithNoirWallet,
  readCashOut,
  stageOf,
  startCashOut,
  subscribeToSaved,
} from "./cash-out.ts";
import { quote } from "./example-quote.ts";

const { stored } = quote;
const swap = {
  from: "ZEC" as const,
  amount: quote.amount,
  recipient: quote.recipient,
  refundTo: quote.refundTo,
};
const QUOTED_AT = Date.parse("2026-12-26T18:40:43.377Z");
const SEND_BEFORE = QUOTED_AT + 1_000_000;
const SAVED = `no ${String(SEND_BEFORE)} ${stored}`;
const OTHER = `no ${String(SEND_BEFORE)} another quote`;

const items = new Map<string, string>();
const storage = {
  getItem: (key: string) => items.get(key) ?? null,
  setItem: (key: string, value: string) => items.set(key, value),
  removeItem: (key: string) => items.delete(key),
};
Object.defineProperty(globalThis, "localStorage", { value: storage });

function cashOut(): CashOut {
  const saved = readCashOut(getSaved());
  assert.ok(saved);
  return saved;
}

/** The mark that says what NoirWallet did, as a reload would find it. */
function savedMark(): string | undefined {
  return readCashOut(getSaved())?.sent;
}

function install(send: () => unknown, connect: () => unknown = () => ({ shielded: "u1" })) {
  const zcash = fakeProvider({ zcash_getAccounts: connect, zcash_sendTransaction: send });
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), { noirwallet: { zcash } }),
  });
  return zcash;
}

/** Answers as 1Click did when it made the stored quote. */
function replayQuote() {
  const [, signature, , , , ...rest] = stored.split("~");
  const [amountInFormatted, amountInUsd, amountOut, amountOutFormatted, amountOutUsd] = rest;
  const [minAmountOut, depositAddress, deadline, timeWhenInactive, seconds] = rest.slice(5);
  const [refundFee, withdrawFee, timestamp] = rest.slice(10);
  const answer = {
    signature: `ed25519:${String(signature)}`,
    timestamp,
    quote: {
      ...{ amountInFormatted, amountInUsd, amountOut, amountOutFormatted, amountOutUsd },
      ...{ minAmountOut, depositAddress, deadline, timeWhenInactive },
      ...{ timeEstimate: Number(seconds), refundFee, withdrawFee },
    },
  };
  mock.method(globalThis, "fetch", () => Promise.resolve(Response.json(answer)));
}

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: QUOTED_AT });
  Object.assign(globalThis, { window: new EventTarget() });
  items.clear();
});
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

test("saves a quote so that a reload finds it", async () => {
  replayQuote();
  let changes = 0;
  const stop = subscribeToSaved(() => {
    changes += 1;
  });
  await startCashOut(swap);
  assert.deepEqual({ ...cashOut(), sendBefore: 0 }, { quote, sendBefore: 0, sent: "no" });
  // 30 minutes, minus 460 seconds for the swap and 5 minutes for the transaction.
  assert.equal(cashOut().sendBefore - QUOTED_AT, 1040_000);
  forgetCashOut();
  stop();
  assert.deepEqual([getSaved(), changes], [null, 2]);
});

test("gives no deposit address if the browser does not save it", async () => {
  replayQuote();
  mock.method(storage, "setItem", () => {
    throw new Error("QuotaExceededError");
  });
  await assert.rejects(startCashOut(swap), NotSavedError);
  assert.equal(getSaved(), null);
});

test("keeps a cash-out that another tab started first", async () => {
  replayQuote();
  const first = `maybe ${String(SEND_BEFORE)} ${stored}`;
  items.set("cash-out", first);
  await startCashOut(swap);
  assert.equal(getSaved(), first);
});

test("reads only what 1Click signed", () => {
  assert.equal(readCashOut(SAVED)?.quote.depositAddress, "t1J4BJYUtRtS3BNhSniWk9UA5qvV1enLR6C");
  for (const damaged of [
    null,
    "",
    "no",
    SAVED.replace("no", "perhaps"),
    SAVED.replace(String(SEND_BEFORE), "soon"),
    SAVED.replace("t1J4BJYUtRtS3BNhSniWk9UA5qvV1enLR6C", "t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua"),
  ])
    assert.equal(readCashOut(damaged), null);
});

test("marks the payment before NoirWallet opens", async () => {
  items.set("cash-out", SAVED);
  const marks: unknown[] = [];
  install(() => {
    marks.push(savedMark());
    return "ab".repeat(32);
  });
  await payWithNoirWallet(cashOut());
  assert.deepEqual([...marks, savedMark()], ["maybe", "yes"]);
});

test("offers to pay again only after a decline", async () => {
  items.set("cash-out", SAVED);
  install(() => {
    throw new Error("User rejected the transaction");
  });
  await assert.rejects(payWithNoirWallet(cashOut()), { problem: "refused" });
  assert.equal(savedMark(), "no");

  install(() => {
    throw new Error("Noir Wallet request timed out.");
  });
  await payWithNoirWallet(cashOut());
  assert.equal(savedMark(), "maybe");
});

test("sends nothing if the time is over or the quote was replaced while connecting", async () => {
  for (const change of [
    () => {
      mock.timers.setTime(SEND_BEFORE);
    },
    () => items.set("cash-out", OTHER),
    () => items.set("cash-out", SAVED.replace("no", "maybe")),
  ]) {
    mock.timers.setTime(QUOTED_AT);
    items.set("cash-out", SAVED);
    const wallet = install(
      () => "ab".repeat(32),
      () => {
        change();
        return { shielded: "u1" };
      },
    );
    await payWithNoirWallet(cashOut());
    assert.deepEqual(wallet.calls, ["zcash_getAccounts"]);
  }
});

test("shows the deposit address only while a payment is safe", () => {
  const waiting = { sent: "no", status: "PENDING_DEPOSIT", isTooLate: false, isPaying: false };
  const stages: [Partial<Parameters<typeof stageOf>[0]>, string][] = [
    [{}, "send"],
    [{ status: null }, "checking"],
    [{ isTooLate: true }, "too-late"],
    [{ sent: "maybe" }, "unconfirmed"],
    [{ sent: "maybe", isTooLate: true }, "unconfirmed"],
    [{ sent: "maybe", isPaying: true }, "in-wallet"],
    [{ sent: "maybe", isPaying: true, isTooLate: true }, "in-wallet-too-late"],
    [{ sent: "yes", isTooLate: true }, "sent"],
    [{ status: "KNOWN_DEPOSIT_TX", isTooLate: true }, "arriving"],
    [{ status: "PROCESSING", sent: "maybe" }, "swapping"],
    [{ status: "INCOMPLETE_DEPOSIT" }, "too-little"],
    [{ status: "SUCCESS" }, "done"],
    [{ status: "REFUNDED", sent: "yes" }, "refunded"],
    [{ status: "FAILED" }, "failed"],
    [{ status: "NOT_FOUND" }, "unknown"],
  ];
  for (const [change, stage] of stages)
    assert.equal(stageOf({ ...waiting, ...change } as Parameters<typeof stageOf>[0]), stage);
  assert.deepEqual(
    (["done", "refunded", "failed", "send", "too-little", "unknown"] as const).map(isFinal),
    [true, true, true, false, false, false],
  );
});
