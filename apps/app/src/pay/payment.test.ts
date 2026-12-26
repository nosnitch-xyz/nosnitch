import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { decodeReceipt } from "../lib/receipt-link.ts";
import {
  FakeWorld,
  HASH,
  invoice,
  MIN_ZATOSHI,
  MINUTE,
  NOW,
  never,
  PAYER,
  PAYOUT,
  REFUND_TX,
  settle,
  swap,
  USDT,
} from "./fake-world.ts";

const OTHER_ACCOUNT = `0x${"77".repeat(20)}`;

let world: FakeWorld;

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: NOW });
  world = new FakeWorld();
});

afterEach(() => {
  mock.timers.reset();
});

test("pays, and calls it paid only after the payout is found on Zcash", async () => {
  const tab = await world.open();
  assert.equal(tab.step, "unpaid/none");
  await tab.connect();
  assert.equal(tab.step, "unpaid/ready");
  await tab.pay();
  assert.equal(tab.step, "sent");
  assert.deepEqual(world.log, [
    "preview",
    "quote",
    "save",
    "save as sent",
    "wallet: 20 USDT from 0x4020",
    "save as sent",
  ]);

  world.swapStatus = () => Promise.resolve(swap("PROCESSING"));
  await world.wait(MINUTE);
  assert.equal(tab.step, "sent");

  world.swapStatus = () => Promise.resolve(swap("SUCCESS", { originTxs: [REFUND_TX, HASH] }));
  await world.wait(MINUTE);
  assert.equal(tab.step, "delivering");

  world.payouts = [PAYOUT];
  await world.wait(MINUTE);
  const state = tab.payment.getState();
  assert.ok(state.step === "paid" && state.receipt);
  assert.deepEqual(decodeReceipt(state.receipt), {
    invoice,
    quote: "signed-1",
    transfer: HASH,
    height: PAYOUT.height,
  });
});

test("does not take a smaller or an older payout for this payment", async () => {
  world.swapStatus = () => Promise.resolve(swap("SUCCESS", { originTxs: [HASH] }));
  const tab = await world.pay();
  world.payouts = [
    { ...PAYOUT, zatoshi: MIN_ZATOSHI - 1n },
    { ...PAYOUT, height: 3_700_000 },
  ];
  await world.wait(MINUTE);
  assert.equal(tab.step, "delivering");
});

test("names the transaction that 1Click saw when the wallet replaced its own", async () => {
  world.sendUsdt = () => Promise.resolve(`0x${"12".repeat(32)}`);
  const tooSmall = `0x${"ef".repeat(32)}`;
  world.swapStatus = () =>
    Promise.resolve(swap("SUCCESS", { originTxs: [REFUND_TX, tooSmall, HASH] }));
  const tab = await world.pay();
  world.payouts = [PAYOUT];
  await world.wait(MINUTE);
  const state = tab.payment.getState();
  assert.ok(state.step === "paid" && state.receipt);
  assert.equal(decodeReceipt(state.receipt)?.transfer, HASH);
});

test("shows a payout from before the invoice, and still offers to pay", async () => {
  const time = invoice.created - 16 * 60;
  world.payouts = [{ ...PAYOUT, time }];
  const state = (await world.open()).payment.getState();
  assert.ok(state.step === "unpaid" && state.earlier.length === 1);
  world.payouts = [{ ...PAYOUT, time: time + 120 }];
  assert.equal((await world.open()).step, "paid-before", "block times are estimates");
});

test("offers no payment while the search for a payout fails", async () => {
  world.height = null;
  const tab = await world.open();
  assert.equal(tab.step, "unknown");
  world.height = 3_700_001;
  tab.payment.resume();
  await settle();
  assert.equal(tab.step, "unpaid/none");
});

test("needs an account that is not listed and has enough USDT", async () => {
  const tab = await world.open();
  world.isSanctioned = () => Promise.resolve(true);
  await tab.connect();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "listed"]);
  world.isSanctioned = () => Promise.reject(new Error("no answer"));
  await tab.connect();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "list-unclear"]);
  assert.deepEqual(world.log, [], "1Click must not hear of the account before the check");

  world.isSanctioned = () => Promise.resolve(false);
  world.balances.set(PAYER, 20n * USDT - 1n);
  await tab.connect();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "too-little-usdt"]);
  assert.deepEqual(world.log, [], "1Click must not hear of an account that cannot pay");
  await tab.pay();
  assert.equal(world.sent.length, 0);
});

test("checks again when the wallet changes the account or the network", async () => {
  const tab = await world.open();
  await tab.connect();
  world.onChain(false);
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "wrong-chain"]);
  world.onAccount(OTHER_ACCOUNT);
  await settle();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "too-little-usdt"]);
  world.onAccount(null);
  assert.equal(tab.step, "unpaid/none");
});

test("starts no payment when the browser cannot save it", async () => {
  world.storage = "is blocked";
  const blocked = await world.open();
  assert.equal(blocked.step, "unpaid/no-storage");
  await blocked.connect();
  assert.equal(blocked.step, "unpaid/no-storage");

  for (const broken of ["is full", "drops writes"] as const) {
    world.storage = "works";
    const tab = await world.open();
    await tab.connect();
    world.storage = broken;
    await tab.pay();
    assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "not-saved"]);
  }
  assert.equal(world.count("wallet"), 0);
});

test("goes on after a reload at every step", async () => {
  world.sendUsdt = never;
  const paying = await world.pay();
  assert.equal(paying.step, "confirming");
  paying.close();

  const reload = async () => {
    const tab = await world.open();
    tab.close();
    return tab.step;
  };
  assert.equal(await reload(), "sent", "the wallet may still be open");
  world.swapStatus = () => Promise.resolve(swap("INCOMPLETE_DEPOSIT", { deposited: USDT }));
  assert.equal(await reload(), "sent");
  world.swapStatus = () => Promise.resolve(swap("PROCESSING"));
  assert.equal(await reload(), "sent");
  world.swapStatus = () => Promise.resolve(swap("SUCCESS", { originTxs: [HASH] }));
  assert.equal(await reload(), "delivering");
  world.payouts = [PAYOUT];
  assert.equal(await reload(), "paid");
  world.swapStatus = () => Promise.resolve(swap("REFUNDED"));
  assert.equal(await reload(), "refunded");
  world.swapStatus = () => Promise.resolve(swap("FAILED"));
  assert.equal(await reload(), "failed");
});

test("sends nothing at a price that somebody takes a fee from", async () => {
  world.valueKept = 0.95;
  const tab = await world.open();
  await tab.connect();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "bad-price"]);
  world.valueKept = 0.98;
  await tab.connect();
  world.valueKept = 0.95;
  await tab.pay();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "bad-price"]);
  assert.deepEqual([world.sent.length, world.stored.size], [0, 0]);
});

test("sends nothing at a much worse price than the page showed", async () => {
  const tab = await world.open();
  await tab.connect();
  world.amountOut = 2_390_000n;
  await tab.pay();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "price-changed"]);
  assert.equal(world.sent.length, 0);
  await tab.pay();
  assert.equal(tab.step, "sent");
  assert.equal(world.count("quote"), 1);
});
