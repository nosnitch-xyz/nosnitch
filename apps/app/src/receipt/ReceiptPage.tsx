import { Button, Column, Row, Text } from "@once-ui-system/core";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { formatTime } from "../format.ts";
import { decodeReceipt, type Receipt } from "../lib/receipt-link.ts";
import { Columns, Stack } from "../PageFrame.tsx";
import { PageIntro } from "../PageIntro.tsx";
import { CheckList } from "./CheckList.tsx";
import { judge, type Verdict, verdictOf } from "./judge.ts";
import { Meaning } from "./Meaning.tsx";
import { Paper } from "./Paper.tsx";
import styles from "./receipt.module.css";
import { useFacts } from "./useFacts.ts";

const INTRO: Record<Verdict, { title: string; text: string }> = {
  reading: {
    title: "Checking this receipt…",
    text: "Your browser is comparing it with BNB Chain and Zcash.",
  },
  paid: {
    title: "This payment arrived.",
    text: "Your browser just checked it against 1Click’s signature, BNB Chain, and Zcash. You don’t have to believe the person who sent you the link.",
  },
  failed: {
    title: "This receipt doesn’t prove a payment.",
    text: "It didn’t pass all three checks. Don’t count the invoice as paid because of it.",
  },
  unfinished: {
    title: "We couldn’t finish checking.",
    text: "A public server didn’t answer. That says nothing about the payment, so try again in a minute.",
  },
};

function CheckedReceipt({ receipt }: Readonly<{ receipt: Receipt }>) {
  const { facts, retry } = useFacts(receipt);
  const [openedAt] = useState(() => Date.now() / 1000);
  const status = useRef<HTMLDivElement>(null);
  const checks = judge(receipt, facts);
  const verdict = verdictOf(checks);
  const { title, text } = INTRO[verdict];
  // Chrome leaves links to the page itself out of a PDF. The "?" makes this one another address.
  const link = `${location.origin}${location.pathname}?${location.hash}`;

  return (
    <>
      <Column ref={status} role="status" tabIndex={-1} fillWidth>
        <PageIntro title={title}>
          <span className={styles.screenOnly}>{text}</span>
          <span className={styles.printOnly}>
            Checked in a browser on {formatTime(openedAt)}. A printed copy can be changed, so{" "}
            <a href={link}>open the receipt link</a> to check it yourself.
          </span>
        </PageIntro>
      </Column>
      {verdict === "unfinished" && (
        <Row>
          <Button
            onClick={() => {
              status.current?.focus(); // the button disappears
              retry();
            }}
          >
            Try again
          </Button>
        </Row>
      )}
      <Columns>
        <Stack>
          <Paper receipt={receipt} checks={checks} verdict={verdict} />
          <Column gap="16" className={styles.screenOnly}>
            <Text onBackground="neutral-medium">
              Anyone with this link can read everything on this page. We never receive it. 1Click
              and two public BNB Chain servers see which payment you look up. The Zcash server only
              sees that you read a fixed part of the chain.
            </Text>
            {verdict !== "reading" && (
              <Row>
                <Button
                  variant="secondary"
                  onClick={() => {
                    print();
                  }}
                >
                  Print or save as PDF
                </Button>
              </Row>
            )}
          </Column>
        </Stack>
        <Stack>
          <CheckList checks={checks} />
          {verdict === "paid" && <Meaning />}
        </Stack>
      </Columns>
    </>
  );
}

function subscribeToHash(onChange: () => void) {
  addEventListener("hashchange", onChange);
  return () => {
    removeEventListener("hashchange", onChange);
  };
}

export default function ReceiptPage() {
  // A second receipt link in the same tab changes only the part after "#", without a page load.
  const hash = useSyncExternalStore(subscribeToHash, () => location.hash);
  const receipt = useMemo(() => decodeReceipt(hash), [hash]);
  if (!receipt)
    return (
      <PageIntro title="This receipt link isn’t complete.">
        Part of it is missing or changed. Ask for the link again, and copy all of it.
      </PageIntro>
    );
  return <CheckedReceipt key={hash} receipt={receipt} />;
}
