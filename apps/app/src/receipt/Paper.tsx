import { Column, SmartLink, Text } from "@once-ui-system/core";
import { Exposed, Redacted } from "../Evidence.tsx";
import { formatCount, formatTime, formatZec } from "../format.ts";
import type { Receipt } from "../lib/receipt-link.ts";
import { Fact, Facts, Sheet } from "../Sheet.tsx";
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
    <Sheet
      title={
        <span className={styles.head}>
          Payment receipt <span className={styles.stamp}>{STAMP[verdict]}</span>
        </span>
      }
    >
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
            "is what the link says. The three checks show what is confirmed."
          )}
        </Text>
      </Column>
      <Facts>
        {invoice.from && (
          <Fact label="Invoice from">
            <bdi>{invoice.from}</bdi>
          </Fact>
        )}
        {invoice.note && (
          <Fact label="For">
            <bdi>{invoice.note}</bdi>
          </Fact>
        )}
        <Fact label="Invoice made">{formatTime(invoice.created)}</Fact>
        {sent && <Fact label="USDT sent">{formatTime(sent.time)}</Fact>}
        {sent && (
          <Fact label="From wallet" isLong>
            <Exposed>{sent.from}</Exposed>
          </Fact>
        )}
        {quote && (
          <Fact label="Deposit address" isLong>
            <Exposed>{quote.depositAddress}</Exposed>
          </Fact>
        )}
        <Fact label="BNB Chain transaction" isLong>
          <SmartLink href={`${TRANSACTION_URL}${hash}`}>{hash}</SmartLink>
        </Fact>
        {payout && (
          <Fact label="ZEC arrived">
            about {formatTime(payout.time)}, estimated from nearby blocks
          </Fact>
        )}
        <Fact label="At ZEC address" isLong>
          <Exposed>{invoice.address}</Exposed>
        </Fact>
        <Fact label="Zcash block">
          <SmartLink href={`${ZCASH_BLOCK_URL}${String(height)}`}>{formatCount(height)}</SmartLink>
        </Fact>
        <Fact label="Balance of the receiver">
          <Redacted label="not public" />
        </Fact>
        <Fact label="Where the ZEC went next">
          <Redacted label="not public" />
        </Fact>
      </Facts>
      <Text textVariant="body-default-s" onBackground="neutral-medium">
        Times are in your time zone, {Intl.DateTimeFormat().resolvedOptions().timeZone}. Nobody
        signed the name, the note, and the date of the invoice. Whoever made the link could change
        them.
      </Text>
    </Sheet>
  );
}
