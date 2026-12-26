import {
  type Address,
  findPayouts,
  type History,
  type HistoryPayout,
  payoutCount,
} from "@nosnitch/zcash";
import { Button, Column, Feedback, Heading, Text } from "@once-ui-system/core";
import { useMemo, useState } from "react";
import { Exposed } from "../Evidence.tsx";
import { formatCount, formatZec } from "../format.ts";
import { PayoutList } from "./PayoutList.tsx";

const PREVIEW_LENGTH = 10;

function PublicPayouts({ payouts }: Readonly<{ payouts: HistoryPayout[] }>) {
  const [showsAll, setShowsAll] = useState(false);
  const total = payouts.reduce((sum, { zatoshi }) => sum + zatoshi, 0n);
  const isLinked = payouts.length > 1;
  const newestFirst = payouts.toReversed();
  return (
    <Column background="surface" border radius="l" padding="24" gap="16" fillWidth>
      <Heading as="h2" textVariant="display-strong-xs">
        {isLinked
          ? `${formatCount(payouts.length)} payouts to this address are public`
          : "One payout to this address is public"}
      </Heading>
      {isLinked && (
        <Text>
          They all went to the same address, so anyone can add them up:{" "}
          <Exposed>{formatZec(total)}</Exposed>
        </Text>
      )}
      <Text onBackground="neutral-medium">
        You can’t undo this, but you can stop adding to it: use a new address for every swap.
      </Text>
      <PayoutList payouts={showsAll ? newestFirst : newestFirst.slice(0, PREVIEW_LENGTH)} />
      {!showsAll && payouts.length > PREVIEW_LENGTH && (
        <Button
          variant="secondary"
          onClick={() => {
            setShowsAll(true);
          }}
        >
          {`Show all ${formatCount(payouts.length)}`}
        </Button>
      )}
    </Column>
  );
}

function ShieldedResult({ history, orchard }: Readonly<{ history: History; orchard: Uint8Array }>) {
  const payouts = useMemo(() => findPayouts(history, orchard), [history, orchard]);
  if (payouts.length > 0) return <PublicPayouts payouts={payouts} />;
  return (
    <Feedback
      tone="success"
      title="No public payouts to this address"
      description={`It isn’t in any of the ${formatCount(payoutCount(history))} payouts by the NEAR Intents bridge since 1 September 2026. Other bridges aren’t part of this check. Many wallets make a new address each time, so check your older ones too.`}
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
