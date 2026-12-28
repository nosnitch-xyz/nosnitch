import { Button, Column, Feedback, Heading, Row, SmartLink, Text } from "@once-ui-system/core";
import { useEffect, useState } from "react";
import { formatZec } from "../format.ts";
import type { Quote, SwapStatus } from "../lib/one-click/index.ts";
import { Panel } from "../Panel.tsx";
import { CopyField } from "./CopyField.tsx";
import {
  type CashOut,
  forgetCashOut,
  isFinal,
  markSent,
  payWithNoirWallet,
  type Stage,
  stageOf,
} from "./cash-out.ts";
import { PayOptions } from "./PayOptions.tsx";
import { problemText, SUPPORT_URL, showUsdt, stageText } from "./texts.ts";
import { useSwapStatus } from "./useSwapStatus.ts";

const TRANSACTION_URL = "https://bscscan.com/tx/";
const TRANSACTION_HASH = /^0x[\da-f]{64}$/i;

function useIsPast(time: number): boolean {
  const [isPast, setIsPast] = useState(() => Date.now() >= time);
  useEffect(() => {
    // A single timer for the whole wait would stand still while the computer sleeps.
    const timer = setInterval(() => {
      setIsPast(Date.now() >= time);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [time]);
  return isPast;
}

/** What the user agreed to, to compare with the wallet and with what arrives. */
function Terms({ quote }: Readonly<{ quote: Quote }>) {
  const terms = [
    ["You send", formatZec(quote.amount)],
    ["You get", `about ${showUsdt(quote.amountOut)}, at least ${showUsdt(quote.minAmountOut)}`],
    ["USDT goes to", quote.recipient],
    ["ZEC comes back to", quote.refundTo],
  ];
  return (
    <Column as="dl" gap="12" fillWidth>
      {terms.map(([term, value]) => (
        <div key={term}>
          <Text as="dt" onBackground="neutral-medium">
            {term}
          </Text>
          <Text as="dd" style={{ margin: 0, overflowWrap: "anywhere" }}>
            {value}
          </Text>
        </div>
      ))}
    </Column>
  );
}

/** Links to the USDT transfer on BNB Chain. */
function Payout({ swap }: Readonly<{ swap: SwapStatus | null }>) {
  const hash = swap && swap.status !== "NOT_FOUND" ? swap.destinationTxs[0] : undefined;
  if (!hash || !TRANSACTION_HASH.test(hash)) return null;
  return <SmartLink href={TRANSACTION_URL + hash}>See the transfer on BNB Chain</SmartLink>;
}

/** The way out of a stage, if it has one that cannot lose track of money. */
function NextStep({ cashOut, stage, isTooLate }: Readonly<NextStepProps>) {
  if (stage === "unconfirmed")
    return (
      <Button
        variant="secondary"
        onClick={() => {
          markSent(cashOut, "no");
        }}
      >
        NoirWallet didn’t send it
      </Button>
    );
  if (isFinal(stage)) return <Button onClick={forgetCashOut}>Start a new cash-out</Button>;
  const canLeave =
    stage === "send" ||
    stage === "too-late" ||
    stage === "unknown" ||
    (stage === "sent" && isTooLate);
  if (!canLeave) return null;
  return (
    <Column gap="12">
      <Text onBackground="neutral-medium">
        Starting over makes this page forget the deposit address. Do it only if your ZEC never left
        your wallet, and don’t send any to this address afterwards.
      </Text>
      <Row>
        <Button variant="secondary" onClick={forgetCashOut}>
          I sent no ZEC, start over
        </Button>
      </Row>
    </Column>
  );
}

interface NextStepProps {
  cashOut: CashOut;
  stage: Stage;
  isTooLate: boolean;
}

export function CashOutProgress({ cashOut }: Readonly<{ cashOut: CashOut }>) {
  const { quote, sendBefore, sent } = cashOut;
  const { swap, isFailing } = useSwapStatus(quote.depositAddress);
  const isTooLate = useIsPast(sendBefore);
  const [isPaying, setIsPaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const stage = stageOf({ sent, status: swap?.status ?? null, isTooLate, isPaying });
  const { title, body } = stageText(stage, cashOut, swap);
  const isLate = isTooLate && (stage === "too-late" || stage === "sent" || stage === "unconfirmed");
  const needsHelp = isLate || stage === "failed" || stage === "unknown";

  const pay = async () => {
    setIsPaying(true);
    setProblem(null);
    try {
      await payWithNoirWallet(cashOut);
    } catch (reason) {
      setProblem(problemText(reason));
    }
    setIsPaying(false);
  };

  return (
    <Panel aria-label="Your cash-out">
      <Column gap="12" role="status">
        <Heading as="h2" textVariant="display-strong-xs">
          {title}
        </Heading>
        <Text>{body}</Text>
        {isFailing && (
          <Feedback
            tone="warning"
            title="We can’t reach 1Click right now"
            description="We keep trying. Your cash-out is saved in this browser."
          />
        )}
      </Column>
      <Payout swap={swap} />
      {stage === "send" && (
        <PayOptions
          quote={quote}
          payWithNoirWallet={() => void pay()}
          isPaying={isPaying}
          problem={problem}
        />
      )}
      {needsHelp && (
        <>
          <CopyField
            id="deposit"
            label="Deposit address, only for support"
            value={quote.depositAddress}
          />
          <SmartLink href={SUPPORT_URL}>1Click’s support on Telegram</SmartLink>
        </>
      )}
      <Terms quote={quote} />
      <NextStep cashOut={cashOut} stage={stage} isTooLate={isTooLate} />
    </Panel>
  );
}
