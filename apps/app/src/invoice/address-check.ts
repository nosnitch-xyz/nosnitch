import { findPayouts } from "@nosnitch/zcash";
import type { HistoryState } from "../useHistory.ts";

/** "incomplete" means that no payout was found, but the newest ones are missing. */
export type AddressCheck =
  { status: "checking" | "failed" | "incomplete" | "unused" } | { status: "used"; payouts: number };

/** Looks for public payouts that an Orchard receiver already got. */
export function checkAddress(state: HistoryState, orchard: Uint8Array): AddressCheck {
  if (state.status === "loading") return { status: "checking" };
  if (state.status === "failed") return { status: "failed" };
  const payouts = findPayouts(state.history, orchard).length;
  if (payouts > 0) return { status: "used", payouts };
  if (state.newestBlocks === "reading") return { status: "checking" };
  return { status: state.newestBlocks === "missing" ? "incomplete" : "unused" };
}
