import { parseAddress } from "@nosnitch/zcash";
import { WalletError } from "../lib/bnb-chain/index.ts";
import { connectNoirWallet, sendWithNoirWallet } from "../lib/noir-wallet.ts";
import {
  openQuote,
  type Quote,
  quoteSwap,
  type Swap,
  type SwapStatus,
} from "../lib/one-click/index.ts";
import { rememberAddress } from "../lib/used-addresses.ts";
import { plainZec } from "./fields.ts";

const KEY = "cash-out";
const SENT = ["no", "maybe", "yes"] as const;

export interface CashOut {
  quote: Quote;
  /** Do not send after this time, in milliseconds since 1970 on this device's clock. */
  sendBefore: number;
  /** What NoirWallet did. 1Click's status is the only sign of a payment from another wallet. */
  sent: (typeof SENT)[number];
}

/** The browser refused to save the quote, so its deposit address must not be shown. */
export class NotSavedError extends Error {
  override name = "NotSavedError";
}

const subscribers = new Set<() => void>();

/** For `useSyncExternalStore(subscribeToSaved, getSaved)`. Other tabs change the cash-out too. */
export function subscribeToSaved(onChange: () => void): () => void {
  subscribers.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    subscribers.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function getSaved(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null; // The browser blocks storage. Saving then fails too, before any address is shown.
  }
}

/** Reads a saved cash-out. Returns null if there is none, or if 1Click did not sign its quote. */
export function readCashOut(saved: string | null): CashOut | null {
  const [mark, time, stored] = saved?.split(" ") ?? [];
  const sent = SENT.find((name) => name === mark);
  const quote = stored === undefined ? null : openQuote(stored);
  const sendBefore = Number(time);
  return sent && quote?.from === "ZEC" && Number.isFinite(sendBefore)
    ? { quote, sendBefore, sent }
    : null;
}

function notify(): void {
  for (const onChange of subscribers) onChange();
}

function save({ quote, sendBefore, sent }: CashOut): void {
  try {
    localStorage.setItem(KEY, [sent, sendBefore, quote.stored].join(" "));
  } catch (cause) {
    throw new NotSavedError("The browser did not save the cash-out", { cause });
  }
  notify();
}

/** Gets a deposit address and saves it. The page shows only what is saved. */
export async function startCashOut(swap: Swap): Promise<void> {
  const { sendBefore, ...quote } = await quoteSwap(swap);
  // Another tab may have started one in the meantime. That one may already receive money.
  if (getSaved() !== null) return;
  save({ quote, sendBefore, sent: "no" });
  const refund = parseAddress(quote.refundTo);
  if (refund?.kind === "shielded" && refund.orchard) rememberAddress(refund.orchard);
}

/** Stops following the cash-out. Only for one that is finished, or that got no ZEC. */
export function forgetCashOut(): void {
  localStorage.removeItem(KEY);
  notify();
}

/** Changes the mark unless the saved cash-out is another one by now. */
export function markSent({ quote }: CashOut, sent: CashOut["sent"]): void {
  const saved = readCashOut(getSaved());
  if (saved?.quote.stored === quote.stored) save({ ...saved, sent });
}

/** Sends the ZEC with NoirWallet. Throws only if nothing was sent. */
export async function payWithNoirWallet(cashOut: CashOut): Promise<void> {
  const { depositAddress, amount, stored } = cashOut.quote;
  await connectNoirWallet();
  // Connecting can take minutes. In that time another tab can pay this quote or replace it.
  const saved = readCashOut(getSaved());
  const isOpen = saved?.quote.stored === stored && saved.sent === "no";
  if (!isOpen || Date.now() >= saved.sendBefore) return;

  // Marked before the wallet opens, so that a reload does not offer to pay a second time.
  markSent(cashOut, "maybe");
  try {
    await sendWithNoirWallet(depositAddress, plainZec(amount));
    markSent(cashOut, "yes");
  } catch (error) {
    // After any other problem the ZEC may be on its way, and "maybe" stays.
    if (!(error instanceof WalletError) || error.problem !== "refused") return;
    markSent(cashOut, "no");
    throw error;
  }
}

/** What the page has to say and offer. Only "send" shows the deposit address to pay to. */
export type Stage =
  | "checking"
  | "send"
  | "too-late"
  | "in-wallet"
  | "in-wallet-too-late"
  | "unconfirmed"
  | "sent"
  | "arriving"
  | "swapping"
  | "too-little"
  | "done"
  | "refunded"
  | "failed"
  | "unknown";

const STAGES = {
  NOT_FOUND: "unknown",
  KNOWN_DEPOSIT_TX: "arriving",
  INCOMPLETE_DEPOSIT: "too-little",
  PROCESSING: "swapping",
  SUCCESS: "done",
  REFUNDED: "refunded",
  FAILED: "failed",
} as const;

interface Facts {
  sent: CashOut["sent"];
  /** Null until 1Click answered. Until then nobody knows whether ZEC already arrived. */
  status: SwapStatus["status"] | null;
  isTooLate: boolean;
  /** This page waits for an answer of NoirWallet. */
  isPaying: boolean;
}

export function stageOf({ sent, status, isTooLate, isPaying }: Facts): Stage {
  if (!status) return "checking";
  if (status !== "PENDING_DEPOSIT") return STAGES[status];
  if (sent === "yes") return "sent";
  if (sent === "no") return isTooLate ? "too-late" : "send";
  if (!isPaying) return "unconfirmed";
  return isTooLate ? "in-wallet-too-late" : "in-wallet";
}

/** Nothing changes after these, so the page stops asking. */
export function isFinal(stage: Stage): boolean {
  return stage === "done" || stage === "refunded" || stage === "failed";
}
