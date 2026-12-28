import { findPayouts, type HistoryPayout, parseAddress } from "@nosnitch/zcash";
import { earliestPayment, type Invoice } from "../lib/invoice-link.ts";
import type { HistoryState } from "../useHistory.ts";

/**
 * What came in for an invoice. "shared" means that another invoice has the same address, so nobody
 * can tell which one a payout is for. "unknown" means that the newest payouts are missing.
 */
export type Arrival =
  | { status: "checking" | "unknown" | "none" | "shared" }
  | { status: "arrived"; zatoshi: bigint; time: number };

/** Lists the payouts that can be for this invoice, oldest first. */
export function payoutsFor(invoice: Invoice, state: HistoryState): HistoryPayout[] {
  const address = parseAddress(invoice.address);
  if (state.status !== "ready" || address?.kind !== "shielded" || !address.orchard) return [];
  const since = earliestPayment(invoice);
  return findPayouts(state.history, address.orchard).filter(({ time }) => time >= since);
}

/** Looks on this device for payouts to an invoice, which is one of `all`. */
export function arrivalOf(invoice: Invoice, all: Invoice[], state: HistoryState): Arrival {
  const payouts = payoutsFor(invoice, state);
  const last = payouts.at(-1);
  if (last) {
    const isShared = all.filter(({ address }) => address === invoice.address).length > 1;
    if (isShared) return { status: "shared" };
    const zatoshi = payouts.reduce((sum, payout) => sum + payout.zatoshi, 0n);
    return { status: "arrived", zatoshi, time: last.time };
  }
  if (state.status === "loading") return { status: "checking" };
  if (state.status === "failed") return { status: "unknown" };
  if (state.newestBlocks === "reading") return { status: "checking" };
  return { status: state.newestBlocks === "missing" ? "unknown" : "none" };
}
