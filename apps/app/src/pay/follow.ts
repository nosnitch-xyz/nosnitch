import type { Provider } from "../lib/bnb-chain/index.ts";
import type { Invoice } from "../lib/invoice-link.ts";
import type { SwapStatus } from "../lib/one-click/index.ts";
import { PaymentError, type Problem } from "./problem.ts";
import { createReceipt } from "./receipt.ts";
import { isOver, type SavedPayment } from "./saved-payment.ts";
import type { Services } from "./services.ts";
import type { Sent, State } from "./state.ts";

export const STATUS_POLL_MS = 10_000;
const PAYOUT_POLL_MS = 20_000;
const FINAL = new Set<string | undefined>(["SUCCESS", "REFUNDED", "FAILED"]);

interface Context {
  invoice: Invoice;
  receiver: Uint8Array;
  /** The wallet, if it is still connected. After a reload, 1Click's status alone has to do. */
  provider: Provider | undefined;
  services: Services;
  signal: AbortSignal;
  /** Does nothing after the signal. */
  show: (state: State) => void;
}

/** Says whether 1Click has seen USDT at the deposit address. */
export function hasDeposit(swap: SwapStatus): boolean {
  if (swap.status === "NOT_FOUND") return false;
  return swap.status !== "PENDING_DEPOSIT" || (swap.deposited ?? 0n) > 0n;
}

/** A deposit does not disappear, so an answer without it is older than one with it. */
function newerOf(last: SwapStatus | null, answer: SwapStatus): SwapStatus {
  return last && hasDeposit(last) && !hasDeposit(answer) ? last : answer;
}

/** Waits for the payout on Zcash. 1Click's word alone is not enough to call an invoice paid. */
async function waitForPayout(saved: SavedPayment, originTxs: string[], context: Context) {
  const { invoice, receiver, services, signal, show } = context;
  show({ step: "delivering", saved, isStale: false });
  for (;;) {
    const { payouts, to } = await services.searchPayouts(receiver);
    // 1Click can pay out a little more than the amount it reports, so that amount is not compared.
    const payout = payouts.find(
      ({ height, zatoshi }) => height > saved.searchedTo && zatoshi >= saved.quote.minAmountOut,
    );
    if (payout) {
      const { height } = payout;
      const receipt = await createReceipt(invoice, saved, originTxs, height, services.readTransfer);
      show({ step: "paid", payout, receipt });
      return;
    }
    show({ step: "delivering", saved, isStale: to === null });
    await services.pause(PAYOUT_POLL_MS, signal);
    if (signal.aborted) return;
  }
}

async function showEnd(saved: SavedPayment, swap: SwapStatus, context: Context): Promise<void> {
  if (swap.status === "SUCCESS") await waitForPayout(saved, swap.originTxs, context);
  else if (swap.status === "REFUNDED") context.show({ step: "refunded", refunded: swap.refunded });
  else context.show({ step: "failed", saved });
}

/** Says whether BNB Chain has the transfer, or may still get it. */
export async function mayStillArrive(
  { hash, quote }: SavedPayment,
  services: Services,
): Promise<boolean> {
  if (!hash) return false;
  const found = await services.readTransfer(hash, quote.depositAddress).catch(() => null);
  return !found || found.status === "not-mined" || found.status === "succeeded";
}

/** Says why the invoice can be paid again, or returns null while USDT may be on its way. */
async function whyPayAgain(
  { isLate, transfer, saved }: Sent,
  swap: SwapStatus,
  services: Services,
): Promise<Problem | null> {
  // 1Click made this address, so "not found" is a mistake and says nothing about a deposit.
  if (swap.status === "NOT_FOUND" || hasDeposit(swap)) return null;
  if (transfer === "failed") return new PaymentError("transfer-failed");
  if (!isLate || (await mayStillArrive(saved, services))) return null;
  return new PaymentError("nothing-arrived");
}

/** Shows how a payment goes on that may have been sent. Returns a problem if it can be paid again. */
export async function followPayment(
  saved: SavedPayment,
  context: Context,
): Promise<Problem | null> {
  const { provider, services, signal, show } = context;
  const { depositAddress } = saved.quote;
  let state: Sent = {
    step: "sent",
    saved,
    swap: null,
    isStale: false,
    isLate: false,
    transfer: null,
  };
  let isFinal = false;
  const update = (change: Partial<Sent>) => {
    state = { ...state, ...change };
    if (!isFinal) show(state);
  };
  update({});

  if (provider && saved.hash)
    services.watchTransfer(provider, saved.hash, depositAddress, signal).then(
      (transfer) => {
        update({ transfer });
      },
      () => undefined, // stopped by the signal
    );

  for (;;) {
    const isLate = await isOver(saved, services.serverTime);
    const answer = await services.swapStatus(depositAddress).catch(() => null);
    if (signal.aborted) return null;
    const swap = answer && newerOf(state.swap, answer);

    isFinal = FINAL.has(swap?.status);
    update({ isLate, isStale: !swap, swap: swap ?? state.swap });
    if (swap && isFinal) {
      await showEnd(saved, swap, context);
      return null;
    }

    const problem = swap && (await whyPayAgain(state, swap, services));
    if (problem) return problem;
    await services.pause(STATUS_POLL_MS, signal);
  }
}
