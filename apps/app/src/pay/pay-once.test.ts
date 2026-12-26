import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { WalletError } from "../lib/bnb-chain/index.ts";
import { OneClickError } from "../lib/one-click/index.ts";
import {
  deposit,
  FakeWorld,
  HASH,
  invoice,
  MINUTE,
  NOW,
  never,
  otherAddress,
  PAYOUT,
  settle,
  swap,
  USDT,
} from "./fake-world.ts";

const OTHER_ACCOUNT = `0x${"77".repeat(20)}`;
const declines = () => Promise.reject(new WalletError("refused"));

let world: FakeWorld;

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: NOW });
  world = new FakeWorld();
});

afterEach(() => {
  mock.timers.reset();
});

test("offers no payment when a payout arrived, whatever its amount", async () => {
  world.payouts = [{ ...PAYOUT, zatoshi: 1n }];
  assert.equal((await world.open()).step, "paid-before");
});

test("sends nothing if someone else paid after the page was opened", async () => {
  const tab = await world.open();
  await tab.connect();
  world.height = null;
  await tab.pay();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "not-searched"]);
  world.height = 3_700_004;
  world.payouts = [PAYOUT];
  await tab.pay();
  assert.equal(tab.step, "paid-before");
  assert.deepEqual(world.log, ["preview"]);
});

test("uses the same quote again after a decline, also after a reload", async () => {
  world.sendUsdt = declines;
  const tab = await world.pay();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "refused"]);
  tab.close();

  world.sendUsdt = () => Promise.resolve(HASH);
  assert.equal((await world.pay()).step, "sent");
  assert.equal(world.count("quote"), 1);
  assert.equal(world.sent.length, 1);
});

test("asks for a new quote after a decline when the old one ran out or is another account's", async () => {
  world.sendUsdt = declines;
  const tab = await world.pay();
  await world.wait(23 * MINUTE);
  await tab.pay();
  assert.equal(world.count("quote"), 2);

  world.account = OTHER_ACCOUNT;
  world.balances.set(OTHER_ACCOUNT, 20n * USDT);
  await tab.connect();
  await tab.pay();
  assert.equal(world.count("quote"), 3);
  assert.equal(world.log.at(-2), "wallet: 20 USDT from 0x7777");
});

test("does not pay again if the wallet sent the USDT but said that it did not", async () => {
  world.sendUsdt = declines;
  const tab = await world.pay();
  world.balances.set(deposit(1), 20n * USDT);
  await tab.pay();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "deposit-found"]);
  world.swapStatus = () => Promise.resolve(swap("KNOWN_DEPOSIT_TX"));
  await tab.connect();
  await tab.pay();
  assert.equal(tab.step, "sent");
  assert.equal(world.count("wallet"), 1);
});

test("offers no payment after an unclear answer until the deposit window has passed", async () => {
  world.sendUsdt = () => Promise.reject(new WalletError("unconfirmed"));
  const tab = await world.pay();
  assert.equal(tab.step, "sent");
  await world.wait(36 * MINUTE);
  assert.equal(tab.step, "sent");
  await world.wait(2 * MINUTE);
  assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "nothing-arrived"]);

  world.sendUsdt = () => Promise.resolve(HASH);
  await tab.pay();
  assert.equal(tab.step, "sent");
  assert.deepEqual(world.sent, [deposit(2)]);
});

test("goes on when the wallet sends the USDT but never answers", async () => {
  world.sendUsdt = never;
  const tab = await world.pay();
  await world.wait(MINUTE);
  assert.equal(tab.step, "confirming");
  world.swapStatus = () => Promise.resolve(swap("PROCESSING"));
  await world.wait(MINUTE);
  assert.equal(tab.step, "sent");
});

test("offers to pay again when the wallet never answers and nothing arrives", async () => {
  world.sendUsdt = never;
  const tab = await world.pay();
  await world.wait(36 * MINUTE);
  assert.equal(tab.step, "confirming");
  await world.wait(2 * MINUTE);
  assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "nothing-arrived"]);
});

test("does not end the window while 1Click cannot be reached", async () => {
  world.sendUsdt = () => Promise.reject(new WalletError("unconfirmed"));
  world.swapStatus = () => Promise.reject(new OneClickError("unreachable", ""));
  const tab = await world.pay();
  await world.wait(60 * MINUTE);
  const state = tab.payment.getState();
  assert.ok(state.step === "sent" && state.isStale && state.isLate);
  world.swapStatus = () => Promise.resolve(swap("PROCESSING"));
  await world.wait(MINUTE);
  assert.equal(tab.step, "sent");
});

test("pays once with two tabs", async () => {
  const [first, second] = [await world.open(), await world.open()];
  await first.connect();
  await second.connect();
  world.sendUsdt = never;
  void first.payment.pay();
  void second.payment.pay();
  await settle();
  assert.equal(first.step, "confirming");
  assert.equal(world.count("wallet"), 1);

  await second.connect();
  await second.pay();
  assert.equal(second.step, "sent");
  assert.equal(world.count("wallet"), 1);
});

test("looks for a payment of another tab before it pays", async () => {
  const late = await world.open();
  await late.connect();
  world.isHeard = false;
  await world.pay();
  assert.equal(late.step, "unpaid/ready");
  await late.pay();
  assert.equal(late.step, "sent");
  assert.equal(world.count("wallet"), 1);
});

test("follows a payment that another tab starts", async () => {
  const watching = await world.open();
  await world.pay();
  await settle();
  assert.equal(watching.step, "sent");
});

test("ignores a second press of the pay button", async () => {
  const tab = await world.open();
  await tab.connect();
  void tab.payment.pay();
  void tab.payment.pay();
  await settle();
  assert.equal(world.sent.length, 1);
});

test("pays again after a refund, and keeps the payment until then", async () => {
  world.swapStatus = () => Promise.resolve(swap("REFUNDED", { refunded: 19n * USDT }));
  const tab = await world.pay();
  assert.equal(tab.step, "refunded");
  assert.equal(world.stored.size, 1);
  tab.payment.forget();
  await settle();
  assert.equal(world.stored.size, 0);
  world.swapStatus = () => Promise.resolve(swap("PENDING_DEPOSIT"));
  await tab.pay();
  assert.equal(world.sent.length, 2);
});

test("does not forget a payment that is not final", async () => {
  const tab = await world.pay();
  tab.payment.forget();
  assert.equal(world.stored.size, 1);
  world.stored.clear();
  tab.payment.resume();
  await settle();
  assert.equal(tab.step, "sent", "someone cleared the browser's data");
});

test("offers to pay again after a transfer that failed on BNB Chain", async () => {
  world.watchTransfer = () => Promise.resolve("failed");
  const tab = await world.pay();
  await world.wait(MINUTE);
  assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "transfer-failed"]);
});

test("waits after a transfer that was replaced, or that only BNB Chain knows", async () => {
  world.watchTransfer = () => Promise.resolve("replaced");
  const replaced = await world.pay();
  await world.wait(30 * MINUTE);
  assert.equal(replaced.step, "sent");

  world = new FakeWorld();
  world.watchTransfer = () => Promise.resolve("succeeded");
  const arrived = await world.pay();
  await world.wait(60 * MINUTE);
  const state = arrived.payment.getState();
  assert.ok(state.step === "sent" && state.isLate);
});

test("does not use a saved payment that 1Click did not sign, or that pays another invoice", async () => {
  const tab = await world.pay();
  tab.close();
  const [[key, text] = ["", ""]] = world.stored;
  const saved = JSON.parse(text) as object;
  for (const damaged of ["{", JSON.stringify({ ...saved, quote: "made-up" }), "{}"]) {
    world.stored.set(key, damaged);
    assert.equal((await world.open()).step, "unreadable");
  }

  for (const change of [{ amount: "30" }, { address: otherAddress }]) {
    const other = { ...invoice, ...change };
    const before = new Set(world.stored.keys());
    const otherTab = await world.open(other);
    assert.equal(otherTab.step, "unpaid/none", "every invoice has its own payment");
    await otherTab.connect();
    await otherTab.pay();
    otherTab.close();
    const otherKey = [...world.stored.keys()].find((name) => !before.has(name)) ?? "";
    world.stored.set(otherKey, text);
    assert.equal((await world.open(other)).step, "unreadable");
  }
});

test("removes a declined payment that ran out", async () => {
  world.sendUsdt = declines;
  (await world.pay()).close();
  assert.equal(world.stored.size, 1);
  await world.wait(40 * MINUTE);
  assert.equal((await world.open()).step, "unpaid/none");
  assert.equal(world.stored.size, 0);
});
