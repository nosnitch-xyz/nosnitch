import type { HistoryPayout } from "@nosnitch/zcash";
import type { Price, SwapStatus } from "../lib/one-click/index.ts";
import type { Problem } from "./problem.ts";
import type { SavedPayment } from "./saved-payment.ts";

export type WalletState =
  /** This browser cannot save a payment, so none may start. */
  | { status: "no-storage" }
  | { status: "none" | "connecting" }
  | { status: "checking" | "blocked"; account: string }
  | { status: "ready"; account: string; price: Price };

/** The only state with a pay button, and only while the wallet is "ready". */
export interface Unpaid {
  step: "unpaid";
  /** Payouts from before the invoice. There should be none, because its address is a new one. */
  earlier: HistoryPayout[];
  wallet: WalletState;
  problem: Problem | null;
}

/** The USDT is on its way, or may be. */
export interface Sent {
  step: "sent";
  saved: SavedPayment;
  /** 1Click's last answer, or null before the first one. */
  swap: SwapStatus | null;
  /** The last try to ask 1Click failed. */
  isStale: boolean;
  /** The deposit window has passed, so this takes longer than it should. */
  isLate: boolean;
  /** What the wallet's own server says about the transfer. Only 1Click's status decides. */
  transfer: "succeeded" | "failed" | "replaced" | null;
}

export type State =
  | { step: "searching" }
  /** The search for a payout failed, so nobody can say whether the invoice is paid. */
  | { step: "unknown" }
  /** Someone paid it, but this browser has no saved payment. */
  | { step: "paid-before"; payouts: HistoryPayout[] }
  /** There is a saved payment that cannot be read, so money may be on its way. */
  | { step: "unreadable" }
  | Unpaid
  | { step: "preparing" }
  | { step: "confirming"; saved: SavedPayment }
  | Sent
  /** 1Click reports success, but the payout is not visible on Zcash yet. */
  | { step: "delivering"; saved: SavedPayment; isStale: boolean }
  | { step: "paid"; payout: HistoryPayout; receipt: string | null }
  | { step: "refunded"; refunded: bigint | null }
  | { step: "failed"; saved: SavedPayment };
