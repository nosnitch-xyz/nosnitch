import { Column, Heading, Row, SmartLink, Text } from "@once-ui-system/core";
import type { ReactNode } from "react";
import { Exposed, Redacted } from "../Evidence.tsx";
import { formatCount, formatTime, formatZec } from "../format.ts";
import type { Receipt } from "../lib/receipt-link.ts";
import type { Checks, Verdict } from "./judge.ts";
import styles from "./receipt.module.css";

const TRANSACTION_URL = "https://bscscan.com/tx/";
const ZCASH_BLOCK_URL = "https://blockchair.com/zcash/block/";

const STAMP: Record<Verdict, string> = {
  reading: "Checking",
  paid: "Paid",
  failed: "Not proven",
  unfinished: "Not checked",
};

function Line({ label, children }: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <Row
      as="div"
      fillWidth
      gap="16"
      paddingY="12"
      borderTop
      s={{ direction: "column", gap: "4" }}
      className={styles.line}
    >
      <Text as="dt" onBackground="neutral-medium" className={styles.label}>
        {label}
      </Text>
      <Text as="dd" className={styles.value}>
        {children}
      </Text>
    </Row>
  );
}

interface PaperProps {
  receipt: Receipt;
  checks: Checks;
  verdict: Verdict;
}

/** The receipt as a document. What a check did not confirm is left out or called a claim. */
export function Paper({ receipt, checks, verdict }: Readonly<PaperProps>) {
  const { invoice, transfer: hash } = receipt;
  const quote = checks.quote.status === "passed" ? checks.quote.fact : null;
  const sent = checks.transfer.status === "passed" ? checks.transfer.fact : null;
  const payout = checks.payout.status === "passed" ? checks.payout.fact : null;
  const height = payout?.height ?? receipt.height;
  return (
    <Column as="section" aria-labelledby="paper-title" className={styles.paper} fillWidth gap="24">
      <Row fillWidth wrap horizontal="between" vertical="center" gap="16">
        <Heading as="h2" id="paper-title" textVariant="display-strong-xs">
          Payment receipt
        </Heading>
        <span className={styles.stamp}>{STAMP[verdict]}</span>
      </Row>
      <Column gap="8">
        <Text textVariant="display-strong-m">
          <Exposed>{invoice.amount} USDT</Exposed>
        </Text>
        <Text textVariant="body-default-l">
          {payout && verdict === "paid" ? (
            <>
              arrived as <Exposed>{formatZec(payout.zatoshi)}</Exposed>
            </>
          ) : (
            "is what the link says. The checks below show what is confirmed."
          )}
        </Text>
      </Column>
      <Column as="dl" fillWidth>
        {invoice.from && (
          <Line label="Invoice from">
            <bdi>{invoice.from}</bdi>
          </Line>
        )}
        {invoice.note && (
          <Line label="For">
            <bdi>{invoice.note}</bdi>
          </Line>
        )}
        <Line label="Invoice made">{formatTime(invoice.created)}</Line>
        {sent && <Line label="USDT sent">{formatTime(sent.time)}</Line>}
        {sent && (
          <Line label="From wallet">
            <Exposed>{sent.from}</Exposed>
          </Line>
        )}
        {quote && (
          <Line label="Deposit address">
            <Exposed>{quote.depositAddress}</Exposed>
          </Line>
        )}
        <Line label="BNB Chain transaction">
          <SmartLink href={`${TRANSACTION_URL}${hash}`}>{hash}</SmartLink>
        </Line>
        {payout && (
          <Line label="ZEC arrived">
            about {formatTime(payout.time)}, estimated from nearby blocks
          </Line>
        )}
        <Line label="At ZEC address">
          <Exposed>{invoice.address}</Exposed>
        </Line>
        <Line label="Zcash block">
          <SmartLink href={`${ZCASH_BLOCK_URL}${String(height)}`}>{formatCount(height)}</SmartLink>
        </Line>
        <Line label="Balance of the receiver">
          <Redacted label="not public" />
        </Line>
        <Line label="Where the ZEC went next">
          <Redacted label="not public" />
        </Line>
      </Column>
      <Text textVariant="body-default-s" onBackground="neutral-medium">
        Times are in your time zone, {Intl.DateTimeFormat().resolvedOptions().timeZone}. Nobody
        signed the name, the note, and the date of the invoice. Whoever made the link could change
        them.
      </Text>
    </Column>
  );
}
