import type { HistoryPayout } from "@nosnitch/zcash";
import { type Provider, WalletError } from "../lib/bnb-chain/index.ts";
import { isBadPrice, type Price, type Swap } from "../lib/one-click/index.ts";
import { hasDeposit, mayStillArrive, STATUS_POLL_MS } from "./follow.ts";
import { PaymentError } from "./problem.ts";
import { canStillSend, isOver, type SavedPayment, type SavedPayments } from "./saved-payment.ts";
import type { Services } from "./services.ts";

interface Order {
  /** `refundTo` is the connected account, which passed the sanctions check. */
  swap: Swap;
  /** The price that the payer saw. */
  price: Price;
  provider: Provider;
  store: SavedPayments;
  services: Services;
  search: () => Promise<{ fitting: HistoryPayout[]; to: number | null }>;
  onConfirm: (saved: SavedPayment) => void;
}

/** A new quote may pay out up to 1% less than the price on the page, which is also 1Click's slippage. */
function isMuchWorse(quoted: bigint, shown: bigint): boolean {
  return quoted * 100n < shown * 99n;
}

/** Looks for money from an earlier try, on 1Click and on BNB Chain itself. */
async function hasArrived(
  earlier: SavedPayment,
  { provider, store, services }: Order,
): Promise<boolean> {
  const { depositAddress } = earlier.quote;
  const [swap, balance] = await Promise.all([
    services.swapStatus(depositAddress),
    services.usdtBalance(provider, depositAddress),
  ]);
  // 1Click made this address, so "not found" is a mistake and does not rule a deposit out.
  if (hasDeposit(swap) || (earlier.mayBeSent && swap.status === "NOT_FOUND")) {
    store.save({ ...earlier, mayBeSent: true });
    return true;
  }
  if (balance > 0n) throw new PaymentError("deposit-found");
  return false;
}

/** Waits until 1Click sees the USDT, or it is too late to confirm. */
async function waitForDeposit(
  payment: SavedPayment,
  services: Services,
  signal: AbortSignal,
): Promise<null> {
  while (!signal.aborted && Date.now() < payment.sendBefore) {
    await services.pause(STATUS_POLL_MS, signal);
    const swap = await services.swapStatus(payment.quote.depositAddress).catch(() => null);
    if (swap && hasDeposit(swap)) break;
  }
  return null;
}

async function send(payment: SavedPayment, { provider, store, services }: Order): Promise<void> {
  const { refundTo: from, depositAddress: to, amount } = payment.quote;
  const answered = new AbortController();
  try {
    // Some wallets send the USDT and never answer the page.
    const hash = await Promise.race([
      services.sendUsdt(provider, { from, to, amount }),
      waitForDeposit(payment, services, answered.signal),
    ]);
    if (hash) store.save({ ...payment, mayBeSent: true, hash });
  } catch (error) {
    // Any other failure leaves the payment as "may be sent", because the USDT may be on its way.
    if (!(error instanceof WalletError) || error.problem === "unconfirmed") return;
    store.save({ ...payment, mayBeSent: false });
    throw error;
  } finally {
    answered.abort();
  }
}

/**
 * Pays the invoice once. Only one tab at a time may run this. Throws a problem if nothing was sent,
 * and returns early if the invoice turns out to be paid, or an earlier try did reach 1Click.
 */
export async function sendPayment(order: Order): Promise<void> {
  const { swap, price, store, services } = order;
  const earlier = store.load();
  if (earlier === "unreadable") return;
  if (earlier?.mayBeSent) {
    const isWaiting = !(await isOver(earlier, services.serverTime));
    if (isWaiting || (await mayStillArrive(earlier, services))) return;
  }
  if (earlier && (await hasArrived(earlier, order))) return;

  const { fitting, to } = await order.search();
  if (fitting.length > 0) return;
  if (to === null) throw new PaymentError("not-searched");

  // After a decline the same quote is used again. If the wallet did send the first time after all,
  // 1Click refunds the second transfer to the same address, but would swap one to another address.
  if (!earlier || !canStillSend(earlier, swap.refundTo)) {
    const { sendBefore, refundStart, ...quote } = await services.quoteSwap(swap);
    if (isBadPrice(quote)) throw new PaymentError("bad-price");
    store.save({ quote, sendBefore, refundStart, searchedTo: to, mayBeSent: false, hash: null });
    if (isMuchWorse(quote.amountOut, price.amountOut)) throw new PaymentError("price-changed");
  }

  // Reading it back checks the signature, the invoice's address, and the amount of what was saved.
  const payment = store.load();
  if (payment === null || payment === "unreadable") throw new PaymentError("not-saved");
  if (!canStillSend(payment, swap.refundTo)) throw new PaymentError("expired");
  const unconfirmed = { ...payment, mayBeSent: true };
  store.save(unconfirmed);
  order.onConfirm(unconfirmed);
  await send(payment, order);
}
