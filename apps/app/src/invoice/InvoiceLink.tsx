import { Button, Column, Heading, Input, Row, Text } from "@once-ui-system/core";
import { useState } from "react";
import { Exposed, Redacted } from "../Evidence.tsx";
import { encodeInvoice, type Invoice } from "../lib/invoice-link.ts";

/** Moves keyboard and screen reader users to the link when it appears. */
function focus(element: HTMLElement | null) {
  element?.focus();
}

type InvoiceLinkProps = Readonly<{ invoice: Invoice; pastedAddress: string }>;

export function InvoiceLink({ invoice, pastedAddress }: InvoiceLinkProps) {
  const link = `${location.origin}/pay#${encodeInvoice(invoice)}`;
  const [message, setMessage] = useState("");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Copied.");
    } catch {
      setMessage("Your browser didn’t allow copying. Select the link and copy it yourself.");
    }
  };
  const share = async () => {
    try {
      await navigator.share({ url: link });
    } catch (error) {
      const wasClosed = error instanceof DOMException && error.name === "AbortError";
      if (!wasClosed) setMessage("Sharing didn’t work. Copy the link instead.");
    }
  };

  return (
    <Column
      as="section"
      ref={focus}
      tabIndex={-1}
      aria-labelledby="link-title"
      className="focus-ring"
      background="surface"
      border
      radius="l"
      padding="24"
      gap="16"
      fillWidth
    >
      <Heading as="h2" id="link-title" textVariant="display-strong-xs">
        Your invoice link is ready
      </Heading>
      <Input
        id="link"
        label="Invoice link"
        value={link}
        readOnly
        focusRing
        onFocus={(event) => {
          event.target.select();
        }}
      />
      <Row gap="12" wrap vertical="center">
        <Button onClick={() => void copy()}>Copy link</Button>
        {"share" in navigator && (
          <Button variant="secondary" onClick={() => void share()}>
            Share
          </Button>
        )}
        <Text role="status">{message}</Text>
      </Row>
      <Text>
        The link holds the whole invoice, and anyone who has it can read it. We don’t store it or
        send it anywhere, so keep a copy.
      </Text>
      <Text>
        Once it is paid, anyone can read the amount, <Exposed>{invoice.amount} USDT</Exposed>, your
        client’s wallet, and this address:{" "}
        <Exposed>
          <span style={{ overflowWrap: "anywhere" }}>{invoice.address}</span>
        </Exposed>
      </Text>
      {invoice.address !== pastedAddress && (
        <Text>
          It looks different from the address you pasted because we kept only the Orchard part, so
          that the rest doesn’t become public. It belongs to the same wallet. To check, send a
          little ZEC to it from that wallet: once that confirms, your balance is lower only by the
          fee.
        </Text>
      )}
      <Text>
        What stays covered: your balance <Redacted label="not public" /> and where the ZEC goes next{" "}
        <Redacted label="not public" />
      </Text>
    </Column>
  );
}
