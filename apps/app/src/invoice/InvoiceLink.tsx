import { Button, Heading, Input, Row, Text } from "@once-ui-system/core";
import { useState } from "react";
import { encodeInvoice, type Invoice } from "../lib/invoice-link.ts";
import { Panel } from "../Panel.tsx";

type InvoiceLinkProps = Readonly<{ invoice: Invoice; isSaved: boolean; pastedAddress: string }>;

export function InvoiceLink({ invoice, isSaved, pastedAddress }: InvoiceLinkProps) {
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
    <Panel aria-labelledby="link-title">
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
        The link holds the whole invoice, and anyone who has it can read it.{" "}
        {isSaved
          ? "This browser keeps it in the list below. We never get it."
          : "We never get it, and your browser didn’t save it, so keep a copy."}
      </Text>
      {invoice.address !== pastedAddress && (
        <Text>
          The address on it looks different from the one you pasted. We kept only the Orchard part,
          so that the rest doesn’t become public. It belongs to the same wallet. To check, send a
          little ZEC to it from that wallet: once that confirms, your balance is lower only by the
          fee.
        </Text>
      )}
    </Panel>
  );
}
