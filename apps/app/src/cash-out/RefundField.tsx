import { findPayouts, parseAddress } from "@nosnitch/zcash";
import { Button, Column, Feedback, Input, Row, Text } from "@once-ui-system/core";
import { useMemo, useState, useSyncExternalStore } from "react";
import { connectNoirWallet, hasNoirWallet, subscribeToNoirWallet } from "../lib/noir-wallet.ts";
import { wasAddressUsed } from "../lib/used-addresses.ts";
import { useHistory } from "../useHistory.ts";
import { problemText } from "./texts.ts";

/** Warns about an address that already says something about its owner. */
function usePublicTrace(address: string): string | null {
  const { state } = useHistory();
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
}

export function RefundField({ value, onValueChange, error }: Readonly<RefundFieldProps>) {
  const isInstalled = useSyncExternalStore(subscribeToNoirWallet, hasNoirWallet);
  const [isConnecting, setIsConnecting] = useState(false);
  const [problem, setProblem] = useState("");
  const trace = usePublicTrace(value.trim());

  const connect = async () => {
    setIsConnecting(true);
    setProblem("");
    try {
      onValueChange(await connectNoirWallet());
    } catch (reason) {
      setProblem(problemText(reason));
    }
    setIsConnecting(false);
  };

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
      {isInstalled && (
        <Row gap="12" vertical="center" wrap>
          <Button
            type="button"
            size="s"
            variant="secondary"
            loading={isConnecting}
            onClick={() => void connect()}
          >
            Use my NoirWallet address
          </Button>
          <Text role="status">{isConnecting ? "Confirm in NoirWallet." : problem}</Text>
        </Row>
      )}
      <div role="status">
        {trace && (
          <Feedback tone="warning" title="This address is not private" description={trace} />
        )}
      </div>
    </Column>
  );
}
