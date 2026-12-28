import { Button, Feedback, Heading, Text } from "@once-ui-system/core";
import { useState } from "react";
import { Exposed, Redacted } from "../Evidence.tsx";
import { formatZec } from "../format.ts";
import type { Price, Swap } from "../lib/one-click/index.ts";
import { Panel } from "../Panel.tsx";
import { startCashOut } from "./cash-out.ts";
import { problemText, showUsdt } from "./texts.ts";

interface PriceReviewProps {
  swap: Swap;
  price: Price;
  /** The refund address in the swap is not the text that the user entered. */
  isRefundShortened: boolean;
}

export function PriceReview({ swap, price, isRefundShortened }: Readonly<PriceReviewProps>) {
  const [isStarting, setIsStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const start = async () => {
    setIsStarting(true);
    setProblem(null);
    try {
      await startCashOut(swap); // the page shows the saved cash-out instead of this
    } catch (reason) {
      setProblem(problemText(reason));
      setIsStarting(false);
    }
  };

  return (
    <Panel aria-label="Price">
      <Heading as="h2" textVariant="display-strong-xs">
        {`About ${showUsdt(price.amountOut)} for ${formatZec(swap.amount)}`}
      </Heading>
      <Text>
        {`You get at least ${showUsdt(price.minAmountOut)}, or your ZEC comes back. All fees are included, except the network fee of your wallet. The swap takes about ${String(Math.ceil(price.seconds / 60))} minutes after Zcash confirms your payment.`}
      </Text>
      <Text>
        Anyone will be able to read the amount, <Exposed>{formatZec(swap.amount)}</Exposed>, the
        address that gets the USDT, and your refund address. 1Click’s explorer publishes them.
      </Text>
      {isRefundShortened && (
        <Text>
          Your refund address will look different, because we keep only its Orchard part. The rest
          doesn’t become public, and refunds still reach the same wallet.
        </Text>
      )}
      <Text>
        What stays covered, if you send from a shielded balance: the payments this ZEC came from{" "}
        <Redacted label="not public" />
      </Text>
      <Text onBackground="neutral-medium">
        The price moves. You see the final one together with the deposit address, before you send
        anything.
      </Text>
      <Button loading={isStarting} onClick={() => void start()}>
        Get deposit address
      </Button>
      <div role="alert">
        {problem && <Feedback tone="danger" title="No deposit address yet" description={problem} />}
      </div>
    </Panel>
  );
}
