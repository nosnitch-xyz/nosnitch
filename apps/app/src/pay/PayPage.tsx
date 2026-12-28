import { Text } from "@once-ui-system/core";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { InvoiceSheet, PublicSheet } from "../InvoiceSheets.tsx";
import { decodeInvoice, type Invoice } from "../lib/invoice-link.ts";
import { Columns, Stack } from "../PageFrame.tsx";
import { PageIntro } from "../PageIntro.tsx";
import { PaymentPanel } from "./PaymentPanel.tsx";
import { Payment } from "./payment.ts";
import { WalletSection } from "./WalletSection.tsx";

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
  };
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
    <Columns>
      <Stack>
        <PageIntro title={`Invoice for ${invoice.amount} USDT`}>
          Pay with USDT on BNB Chain, from your own wallet. 1Click by NEAR Intents exchanges it, and
          the person you pay receives another currency, ZEC.
        </PageIntro>
        <InvoiceSheet {...invoice} />
        <Text onBackground="neutral-medium">
          Anyone can make an invoice with any name. Pay only if you know who sent you this link.
        </Text>
      </Stack>
      <Stack>
        <PaymentPanel ref={panel} state={state} invoice={invoice} payment={payment} act={act}>
          {state.step === "unpaid" && (
            <WalletSection state={state} invoice={invoice} payment={payment} act={act} />
          )}
        </PaymentPanel>
        <PublicSheet title="What anyone can look up" amount={invoice.amount} payer="your wallet" />
        <Text onBackground="neutral-medium">
          Like most blockchain payments, this one is public. 1Click’s explorer shows these three
          together. The name and the note stay in the link.
        </Text>
      </Stack>
    </Columns>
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
