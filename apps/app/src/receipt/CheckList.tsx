import { Column, Heading, Icon, Row, Spinner, Text } from "@once-ui-system/core";
import type { ReactNode } from "react";
import { formatCount, formatZec } from "../format.ts";
import { formatUsdt } from "../lib/bnb-chain/index.ts";
import type { Check, Checks } from "./judge.ts";
import styles from "./receipt.module.css";

const RESULTS = {
  passed: { word: "Confirmed", icon: "check", color: "success-medium" },
  failed: { word: "Failed", icon: "close", color: "danger-medium" },
  unavailable: { word: "No answer", icon: "warning", color: "warning-medium" },
  skipped: { word: "Not checked", icon: "minus", color: "neutral-medium" },
} as const;

interface CheckItemProps<T> {
  title: string;
  check: Check<T>;
  /** What to say if no server answered. */
  unavailable?: string;
  /** Says what a passed check found. */
  children: (fact: T) => ReactNode;
}

function CheckItem<T>({ title, check, unavailable, children }: Readonly<CheckItemProps<T>>) {
  const result = check.status === "reading" ? null : RESULTS[check.status];
  return (
    <Row as="li" fillWidth gap="16" paddingY="16" borderTop>
      <Row paddingTop="4">
        {result ? (
          <Icon name={result.icon} size="s" onBackground={result.color} />
        ) : (
          <Spinner size="s" />
        )}
      </Row>
      <Column gap="4" flex={1}>
        <Heading as="h3" textVariant="heading-strong-s">
          {title}: {result?.word ?? "Checking…"}
        </Heading>
        <Text onBackground="neutral-medium">
          {check.status === "passed" && children(check.fact)}
          {check.status === "failed" && check.reason}
          {check.status === "unavailable" && unavailable}
          {check.status === "skipped" && "This needs a quote that belongs to the invoice."}
        </Text>
      </Column>
    </Row>
  );
}

export function CheckList({ checks }: Readonly<{ checks: Checks }>) {
  const refundTo = checks.quote.status === "passed" ? checks.quote.fact.refundTo : "";
  return (
    <Column
      as="section"
      background="surface"
      border
      radius="s"
      padding="32"
      gap="16"
      fillWidth
      s={{ padding: "20" }}
      className={styles.checks}
    >
      <Heading as="h2" textVariant="display-strong-xs">
        Three checks
      </Heading>
      <Column as="ol" fillWidth>
        <CheckItem title="1Click signed the deal" check={checks.quote}>
          {({ amount, minAmountOut }) =>
            `1Click promised at least ${formatZec(minAmountOut)} to this ZEC address for ${formatUsdt(amount)} USDT, and made a deposit address for it. The signature fits.`
          }
        </CheckItem>
        <CheckItem
          title="The USDT arrived"
          check={checks.transfer}
          unavailable="The BNB Chain servers didn’t answer, or didn’t agree."
        >
          {({ amount, from }) => (
            <>
              {formatUsdt(amount)} USDT reached that deposit address.
              {from.toLowerCase() !== refundTo.toLowerCase() &&
                " It came from another wallet than the one the quote was made for. Someone else can pay, for example from an exchange, and the invoice is still paid."}
            </>
          )}
        </CheckItem>
        <CheckItem
          title="The ZEC arrived"
          check={checks.payout}
          unavailable="1Click or the Zcash servers didn’t answer, or don’t have this payment yet."
        >
          {({ zatoshi, height }) =>
            `1Click finished the exchange. ${formatZec(zatoshi)} reached the ZEC address in block ${formatCount(height)}, at a time that fits.`
          }
        </CheckItem>
      </Column>
    </Column>
  );
}
