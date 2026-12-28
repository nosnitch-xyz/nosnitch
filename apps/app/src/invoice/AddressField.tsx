import { newReceiver, orchardAddress, type ViewingKey } from "@nosnitch/zcash";
import { Button, Column, Feedback, Input, Row, Spinner, Text } from "@once-ui-system/core";
import { useRef } from "react";
import { formatCount } from "../format.ts";
import { requestViewingKey } from "../lib/noir-wallet.ts";
import { NoirWalletButton } from "../NoirWalletButton.tsx";
import type { AddressCheck } from "./address-check.ts";

const NOT_CHECKED = {
  failed: {
    title: "We couldn’t check this address for past payouts",
    description:
      "If it was used before, anyone could link the new payment to earlier ones. Make sure it is new.",
  },
  incomplete: {
    title: "We couldn’t check the newest payouts",
    description:
      "Older ones don’t include this address, but it may have been used recently. Make sure it is new.",
  },
};

type NoticeProps = Readonly<{ check: AddressCheck; retry: () => void }>;

/** Says whether the address already has public payouts, or that this could not be checked. */
function Notice({ check, retry }: NoticeProps) {
  if (check.status === "checking")
    return (
      <Row gap="12" vertical="center" paddingX="16">
        <Spinner size="s" />
        <Text>Looking for past payouts to this address…</Text>
      </Row>
    );
  if (check.status === "unused")
    return (
      <Row paddingX="16">
        <Text onBackground="neutral-medium">This address isn’t in any bridge payout we read.</Text>
      </Row>
    );
  if (check.status === "reused")
    return (
      <Feedback
        tone="warning"
        title="You already used this address in this browser"
        description="Anyone could link the new payment to the other invoice or cash-out. And a client who paid the other invoice can’t pay this one. Use a new address from your wallet instead."
      />
    );
  if (check.status === "used")
    return (
      <Feedback
        tone="warning"
        title={
          check.payouts === 1
            ? "This address already has a public payout"
            : `This address already has ${formatCount(check.payouts)} public payouts`
        }
        description="Anyone could link the new payment to earlier ones. Use a new address from your wallet instead."
      />
    );
  return (
    <Feedback tone="warning" {...NOT_CHECKED[check.status]}>
      <Button size="s" variant="secondary" onClick={retry}>
        Try again
      </Button>
    </Feedback>
  );
}

interface AddressFieldProps {
  value: string;
  onValueChange: (value: string) => void;
  error: string | null;
  /** Null until the address is one that an invoice can use. */
  check: AddressCheck | null;
  retry: () => void;
}

export function AddressField(props: Readonly<AddressFieldProps>) {
  const { value, onValueChange, error, check, retry } = props;
  // Asked for once, and never saved.
  const viewingKey = useRef<ViewingKey>(null);
  const makeAddress = async () => {
    viewingKey.current ??= await requestViewingKey();
    onValueChange(orchardAddress(newReceiver(viewingKey.current)));
  };

  return (
    <Column gap="16" fillWidth>
      <Input
        id="address"
        label="Your new ZEC address"
        description="Use a new address for each invoice, because anyone can link payments that go to the same one. Zodl (formerly Zashi) shows a new shielded address each time you open Receive. In another wallet, make a new one first."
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
      <NoirWalletButton needsViewingKey onClick={makeAddress}>
        New address from NoirWallet
      </NoirWalletButton>
      <div role="status">{check && <Notice check={check} retry={retry} />}</div>
    </Column>
  );
}
