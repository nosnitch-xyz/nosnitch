import { type Address, findPayouts, type History, payoutCount } from "@nosnitch/zcash";
import { Feedback } from "@once-ui-system/core";
import { useMemo } from "react";
import { formatCount, formatZec } from "../format.ts";
import { PublicPayouts } from "./PublicPayouts.tsx";

function ShieldedResult({ history, orchard }: Readonly<{ history: History; orchard: Uint8Array }>) {
  const payouts = useMemo(() => findPayouts(history, orchard), [history, orchard]);
  if (payouts.length > 0) {
    const total = payouts.reduce((sum, { zatoshi }) => sum + zatoshi, 0n);
    const isLinked = payouts.length > 1;
    return (
      <PublicPayouts
        title={
          isLinked
            ? `${formatCount(payouts.length)} payouts to this address are public`
            : "One payout to this address is public"
        }
        payouts={payouts}
      >
        {isLinked && (
          <span>
            They all went to the same address, so anyone can add them up:{" "}
            <strong>{formatZec(total)}</strong>
          </span>
        )}
      </PublicPayouts>
    );
  }
  return (
    <Feedback
      tone="success"
      title="No public payouts to this address"
      description={`It isn’t in any of the ${formatCount(payoutCount(history))} payouts by the NEAR Intents bridge since 1 September 2026. Other bridges aren’t part of this check. Many wallets make a new address each time, so check your older ones too, or use your viewing key.`}
    />
  );
}

export function Result({ address, history }: Readonly<{ address: Address; history: History }>) {
  if (address.kind === "transparent")
    return (
      <Feedback
        tone="warning"
        title="This is a transparent address"
        description="Everything it sends and receives is already public. Paste a shielded address to check its payouts."
      />
    );
  if (!address.orchard)
    return (
      <Feedback
        tone="info"
        title="We can’t check this type of address"
        description="It has no Orchard part, which is where the bridge sends shielded payouts. Try an address that starts with u1."
      />
    );
  return <ShieldedResult history={history} orchard={address.orchard} />;
}
