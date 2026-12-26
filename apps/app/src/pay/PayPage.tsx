import { Column, Row, Text } from "@once-ui-system/core";
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Exposed } from "../Evidence.tsx";
import { decodeInvoice, type Invoice } from "../lib/invoice-link.ts";
import { PageIntro } from "../PageIntro.tsx";
import { Panel } from "./Panel.tsx";
import { Payment } from "./payment.ts";
import { WalletSection } from "./WalletSection.tsx";

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
  };
}

function Detail({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <Row gap="16" paddingY="12" borderTop s={{ direction: "column", gap: "4" }}>
      <Text as="dt" onBackground="neutral-medium" style={{ width: "7em", flexShrink: 0 }}>
        {label}
      </Text>
      <Text as="dd" style={{ margin: 0, overflowWrap: "anywhere", minWidth: 0 }}>
        {children}
      </Text>
    </Row>
  );
}

function InvoiceDetails({ invoice }: Readonly<{ invoice: Invoice }>) {
  const { from, note, amount, address } = invoice;
  return (
    <Column as="section" gap="16" fillWidth aria-label="Invoice">
      <Column as="dl" fillWidth style={{ margin: 0 }}>
        <Detail label="From">{from ? <bdi>{from}</bdi> : "No name given"}</Detail>
        {note && (
          <Detail label="For">
            <bdi>{note}</bdi>
          </Detail>
        )}
        <Detail label="Amount">{amount} USDT</Detail>
        <Detail label="Goes to">
          <bdi>{address}</bdi>
        </Detail>
      </Column>
      <Text>
        Anyone can make an invoice with any name. Pay only if you know who sent you this link.
      </Text>
    </Column>
  );
}

function PublicPart({ amount }: Readonly<{ amount: string }>) {
  return (
    <Text onBackground="neutral-medium">
      Like most blockchain payments, this one is public. Anyone can look up{" "}
      <Exposed>your wallet</Exposed>, <Exposed>{amount} USDT</Exposed>, and{" "}
      <Exposed>this invoice’s address</Exposed> together in 1Click’s explorer. The name and the note
      stay in the link.
    </Text>
  );
}

function InvoicePage({ invoice }: Readonly<{ invoice: Invoice }>) {
  const [payment] = useState(() => new Payment(invoice));
  const state = useSyncExternalStore(payment.subscribe, payment.getState);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => payment.start(), [payment]);

  // A press often removes the button that was pressed, so the focus moves to what comes next.
  const act = (action: () => unknown) => () => {
    action();
    panel.current?.focus();
  };

  return (
    <>
      <PageIntro title={`Invoice for ${invoice.amount} USDT`}>
        Pay with USDT on BNB Chain, from your own wallet. 1Click by NEAR Intents exchanges it, and
        the person you pay receives another currency, ZEC.
      </PageIntro>
      <InvoiceDetails invoice={invoice} />
      <Panel ref={panel} state={state} invoice={invoice} payment={payment} act={act}>
        {state.step === "unpaid" && (
          <WalletSection state={state} invoice={invoice} payment={payment} act={act} />
        )}
      </Panel>
      <PublicPart amount={invoice.amount} />
    </>
  );
}

export default function PayPage() {
  const fragment = useSyncExternalStore(subscribeToHash, () => location.hash);
  const invoice = useMemo(() => decodeInvoice(fragment), [fragment]);
  if (!invoice)
    return (
      <PageIntro title="This invoice link doesn’t work.">
        Part of it is missing or was changed on the way. Ask whoever sent it for the link again, and
        open all of it.
      </PageIntro>
    );
  return <InvoicePage key={fragment} invoice={invoice} />;
}
