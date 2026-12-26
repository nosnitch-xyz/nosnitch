import { findPayouts } from "@nosnitch/zcash";
import type { HistoryState } from "../useHistory.ts";

/**
 * "reused" means that this browser already used the address, and "incomplete" that no payout was
 * found, but the newest ones are missing.
 */
export type AddressCheck =
  | { status: "checking" | "failed" | "incomplete" | "unused" | "reused" }
  | { status: "used"; payouts: number };

/** Looks for public payouts that an Orchard receiver already got. */
export function checkAddress(
  state: HistoryState,
  orchard: Uint8Array,
  isReused: boolean,
): AddressCheck {
  const payouts = state.status === "ready" ? findPayouts(state.history, orchard).length : 0;
  if (payouts > 0) return { status: "used", payouts };
  if (isReused) return { status: "reused" };
  if (state.status === "loading") return { status: "checking" };
  if (state.status === "failed") return { status: "failed" };
  if (state.newestBlocks === "reading") return { status: "checking" };
  return { status: state.newestBlocks === "missing" ? "incomplete" : "unused" };
}
