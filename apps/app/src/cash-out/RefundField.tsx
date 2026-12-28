import { findPayouts, parseAddress } from "@nosnitch/zcash";
import { Column, Feedback, Input } from "@once-ui-system/core";
import { useMemo } from "react";
import { connectNoirWallet } from "../lib/noir-wallet.ts";
import { wasAddressUsed } from "../lib/used-addresses.ts";
import { NoirWalletButton } from "../NoirWalletButton.tsx";
import type { HistoryState } from "../useHistory.ts";

/** Warns about an address that already says something about its owner. */
function usePublicTrace(address: string, state: HistoryState): string | null {
  return useMemo(() => {
    const parsed = parseAddress(address);
    if (parsed?.kind === "transparent")
      return "This is a transparent address, so anyone can connect this cash-out to everything else it sent and received. A new shielded address (u1…) is better.";
    if (!parsed?.orchard) return null;
    if (wasAddressUsed(parsed.orchard))
      return "You already used this address in this browser, for an invoice or another cash-out. Anyone could connect this cash-out to it. Use a new address instead.";
    if (state.status !== "ready") return null;
    return findPayouts(state.history, parsed.orchard).length > 0
      ? "This address already has a public payout, for example from an invoice. Anyone could connect this cash-out to it. Use a new address instead."
      : null;
  }, [address, state]);
}

interface RefundFieldProps {
  value: string;
  onValueChange: (value: string) => void;
  error: string | null;
  history: HistoryState;
}

export function RefundField(props: Readonly<RefundFieldProps>) {
  const { value, onValueChange, error, history } = props;
  const trace = usePublicTrace(value.trim(), history);

  return (
    <Column gap="12" fillWidth>
      <Input
        id="refund"
        label="ZEC refund address"
        description="If the swap fails, your ZEC comes back here. The address becomes public with the swap in any case. So use a new shielded one (u1…) of your own, and not one from an invoice."
        value={value}
        onValueChange={onValueChange}
        error={error !== null}
        errorMessage={error}
        required
        focusRing
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <NoirWalletButton
        onClick={async () => {
          onValueChange(await connectNoirWallet());
        }}
      >
        Use my NoirWallet address
      </NoirWalletButton>
      <div role="status">
        {trace && (
          <Feedback tone="warning" title="This address is not private" description={trace} />
        )}
      </div>
    </Column>
  );
}
