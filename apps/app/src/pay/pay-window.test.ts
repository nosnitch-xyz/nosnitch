import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { WalletError } from "../lib/bnb-chain/index.ts";
import { OneClickError } from "../lib/one-click/index.ts";
import { deposit, FakeWorld, HASH, MINUTE, NOW, never, swap, USDT } from "./fake-world.ts";

const declines = () => Promise.reject(new WalletError("refused"));

let world: FakeWorld;

beforeEach(() => {
  mock.timers.enable({ apis: ["Date", "setTimeout"], now: NOW });
  world = new FakeWorld();
});

afterEach(() => {
  mock.timers.reset();
});

test("remembers an earlier try after its time, in case the wallet did send it", async () => {
  world.sendUsdt = declines;
  (await world.pay()).close();
  world.balances.set(deposit(1), 20n * USDT);
  await world.wait(40 * MINUTE);
  world.sendUsdt = () => Promise.resolve(HASH);
  const tab = await world.pay();
  assert.deepEqual([tab.step, tab.problem], ["unpaid/blocked", "deposit-found"]);
  assert.equal(world.sent.length, 0);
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
  await world.wait(21 * MINUTE);
  assert.equal(tab.step, "confirming");
  await world.wait(2 * MINUTE);
  assert.equal(tab.step, "sent", "it is too late to confirm, but it may have been sent");
  await world.wait(13 * MINUTE);
  assert.equal(tab.step, "sent");
  await world.wait(2 * MINUTE);
  assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "nothing-arrived"]);
});

test("does not end the window early when this device's clock is wrong", async () => {
  world.sendUsdt = () => Promise.reject(new WalletError("unconfirmed"));
  let ahead = 60 * MINUTE;
  world.serverTime = () => Promise.resolve(Date.now() - ahead);
  const tab = await world.pay();
  mock.timers.setTime(NOW + 60 * MINUTE);
  await world.wait(MINUTE);
  assert.equal(tab.step, "sent");
  world.serverTime = () => Promise.reject(new Error("no answer"));
  await world.wait(MINUTE);
  assert.equal(tab.step, "sent");
  ahead = 0;
  world.serverTime = () => Promise.resolve(Date.now() - ahead);
  await world.wait(MINUTE);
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

test("does not forget a deposit when 1Click sends an outdated answer", async () => {
  const tab = await world.pay();
  world.transfer = "not-found";
  world.swapStatus = () => Promise.resolve(swap("PROCESSING", { deposited: 20n * USDT }));
  await world.wait(39 * MINUTE);
  for (const old of [swap("PENDING_DEPOSIT"), { status: "NOT_FOUND" } as const]) {
    world.swapStatus = () => Promise.resolve(old);
    await world.wait(MINUTE);
    assert.equal(tab.step, "sent");
  }
  tab.close();
  world.swapStatus = () => Promise.resolve({ status: "NOT_FOUND" });
  const reloaded = await world.open();
  await world.wait(MINUTE);
  assert.equal(reloaded.step, "sent", "1Click made this address, so it cannot be unknown");
});

test("waits while BNB Chain has the transfer or may still get it", async () => {
  const stale = await world.open();
  await stale.connect();
  world.isHeard = false;
  world.transfer = "not-mined";
  const tab = await world.pay();
  await world.wait(60 * MINUTE);
  assert.equal(tab.step, "sent");
  await stale.pay();
  assert.equal(stale.step, "sent");
  assert.equal(world.sent.length, 1);

  world.transfer = "not-found";
  await world.wait(MINUTE);
  assert.deepEqual([tab.step, tab.problem], ["unpaid/ready", "nothing-arrived"]);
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
