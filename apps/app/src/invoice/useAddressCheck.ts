import { parseAddress } from "@nosnitch/zcash";
import { useMemo } from "react";
import { wasAddressUsed } from "../lib/used-addresses.ts";
import { useHistory } from "../useHistory.ts";
import { checkAddress } from "./address-check.ts";

/** Finds the Orchard receiver of an address, and whether it was used before. */
export function useAddressCheck(address: string) {
  const { state, retry } = useHistory();
  const orchard = useMemo(() => {
    const parsed = parseAddress(address);
    return parsed?.kind === "shielded" ? parsed.orchard : null;
  }, [address]);
  // Not read again after the link is made, so the page does not warn about its own invoice.
  const isReused = useMemo(() => orchard !== null && wasAddressUsed(orchard), [orchard]);
  const check = useMemo(
    () => orchard && checkAddress(state, orchard, isReused),
    [orchard, state, isReused],
  );
  return { orchard, check, history: state, retry };
}
