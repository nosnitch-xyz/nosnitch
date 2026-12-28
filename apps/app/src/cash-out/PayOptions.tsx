import { Button, Column, Feedback, Heading, Row, SmartLink, Text } from "@once-ui-system/core";
import { useSyncExternalStore } from "react";
import { hasNoirWallet, NOIR_WALLET_URL, subscribeToNoirWallet } from "../lib/noir-wallet.ts";
import type { Quote } from "../lib/one-click/index.ts";
import { CopyField } from "./CopyField.tsx";
import { paymentRequest, plainZec } from "./fields.ts";
import { QrCode } from "./QrCode.tsx";

interface PayOptionsProps {
  quote: Quote;
  payWithNoirWallet: () => void;
  isPaying: boolean;
  problem: string | null;
}

export function PayOptions(props: Readonly<PayOptionsProps>) {
  const { quote, payWithNoirWallet, isPaying, problem } = props;
  const isInstalled = useSyncExternalStore(subscribeToNoirWallet, hasNoirWallet);
  return (
    <>
      <Column gap="12" fillWidth>
        <Heading as="h3" textVariant="heading-strong-m">
          Pay with NoirWallet
        </Heading>
        {isInstalled ? (
          <>
            <Text>NoirWallet pays from your shielded balance. You only confirm.</Text>
            <Button loading={isPaying} onClick={payWithNoirWallet}>
              Pay with NoirWallet
            </Button>
          </>
        ) : (
          <Text>
            NoirWallet isn’t in this browser. <SmartLink href={NOIR_WALLET_URL}>Get it</SmartLink>,
            then reload this page. Your quote stays here.
          </Text>
        )}
        <div role="alert">
          {problem && <Feedback tone="warning" title="Nothing was sent" description={problem} />}
        </div>
      </Column>
      <Column gap="16" fillWidth>
        <Heading as="h3" textVariant="heading-strong-m">
          Or pay with any Zcash wallet
        </Heading>
        <Text>
          Scan the code, or copy both fields. Send from your shielded balance: ZEC from a
          transparent address shows where it came from.
        </Text>
        <Row fillWidth gap="24" s={{ direction: "column" }}>
          <QrCode
            text={paymentRequest(quote.depositAddress, quote.amount)}
            label="QR code with the deposit address and the amount"
          />
          <Column flex={1} gap="16">
            <CopyField id="deposit" label="Deposit address" value={quote.depositAddress} />
            <CopyField id="exact" label="Exact amount in ZEC" value={plainZec(quote.amount)} />
          </Column>
        </Row>
        <Text onBackground="neutral-medium">
          Your payment shows up here a few minutes after you send it. Don’t send it twice.
        </Text>
      </Column>
    </>
  );
}
