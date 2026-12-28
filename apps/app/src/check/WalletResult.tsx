import {
  findWalletPayouts,
  type History,
  payoutCount,
  type ViewingKey,
  type WalletPayout,
} from "@nosnitch/zcash";
import { Feedback, Row, Spinner, Text } from "@once-ui-system/core";
import { useEffect, useState } from "react";
import { formatCount, formatZec } from "../format.ts";
import { PublicPayouts } from "./PublicPayouts.tsx";

type WalletResultProps = Readonly<{ history: History; viewingKey: ViewingKey }>;

/** The payouts to a wallet, or null while they are being looked up. */
function useWalletPayouts({ history, viewingKey }: WalletResultProps): WalletPayout[] | null {
  const [found, setFound] = useState<(WalletResultProps & { payouts: WalletPayout[] }) | null>(
    null,
  );
  useEffect(() => {
    let isActive = true;
    void findWalletPayouts(history, viewingKey).then((payouts) => {
      if (isActive) setFound({ history, viewingKey, payouts });
    });
    return () => {
      isActive = false;
    };
  }, [history, viewingKey]);
  // An answer for an older history could miss the newest payouts.
  return found?.history === history && found.viewingKey === viewingKey ? found.payouts : null;
}

/** Says what others can work out from the payouts, with the number of those to each address. */
function connection(payouts: WalletPayout[], counts: number[]): string {
  if (payouts.length === 1) return "It went to one of your addresses.";
  const total = formatZec(payouts.reduce((sum, { zatoshi }) => sum + zatoshi, 0n));
  if (counts.length === 1)
    return `They all went to the same address, so anyone can add them up: ${total}.`;
  const linked = payouts.length - counts.filter((count) => count === 1).length;
  return `They went to ${formatCount(counts.length)} addresses and add up to ${total}. ${
    linked > 0
      ? `${formatCount(linked)} of them share an address with another one, so anyone can connect those.`
      : "Each has its own address, so the addresses don’t tell anyone that they belong together."
  }`;
}

export function WalletResult(props: WalletResultProps) {
  const payouts = useWalletPayouts(props);
  if (!payouts)
    return (
      <Row gap="12" vertical="center">
        <Spinner size="s" />
        <Text>Checking all addresses of this wallet…</Text>
      </Row>
    );
  if (payouts.length === 0)
    return (
      <Feedback
        tone="success"
        title="No public payouts to this wallet"
        description={`None of the ${formatCount(payoutCount(props.history))} payouts by the NEAR Intents bridge since 1 September 2026 went to one of its addresses. Other bridges aren’t part of this check. Another account in your wallet has its own key, so check it too.`}
      />
    );
  const counts = new Map<bigint, number>();
  for (const { index } of payouts) counts.set(index, (counts.get(index) ?? 0) + 1);
  const addresses = [...counts.keys()];
  return (
    <PublicPayouts
      title={
        payouts.length === 1
          ? "One payout to this wallet is public"
          : `${formatCount(payouts.length)} payouts to this wallet are public`
      }
      payouts={payouts}
      receiver={
        addresses.length > 1
          ? ({ index }) => ` to address ${formatCount(addresses.indexOf(index) + 1)}`
          : undefined
      }
    >
      <span>{connection(payouts, [...counts.values()])}</span>
    </PublicPayouts>
  );
}
