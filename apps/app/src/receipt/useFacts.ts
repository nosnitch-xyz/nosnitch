import type { MinedPayout } from "@nosnitch/zcash";
import { useEffect, useMemo, useState } from "react";
import { readTransfer, type TransferLookup } from "../lib/bnb-chain/index.ts";
import { openQuote, type SwapStatus, swapStatus } from "../lib/one-click/index.ts";
import type { Receipt } from "../lib/receipt-link.ts";
import type { Answer, Facts } from "./judge.ts";
import { payoutsAround } from "./payouts-around.ts";

/** Collects what the public sources say about a receipt. Asks nothing if 1Click did not sign it. */
export function useFacts({ quote: stored, transfer: hash, height }: Receipt): {
  facts: Facts;
  retry: () => void;
} {
  const quote = useMemo(() => openQuote(stored), [stored]);
  const [transfer, setTransfer] = useState<Answer<TransferLookup>>("reading");
  const [swap, setSwap] = useState<Answer<SwapStatus>>("reading");
  const [payouts, setPayouts] = useState<Answer<MinedPayout[]>>("reading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!quote) return;
    let isActive = true;
    const collect = async <T>(request: Promise<T>, set: (answer: Answer<T>) => void) => {
      const answer = await request.catch(() => "unavailable" as const);
      if (isActive) set(answer);
    };
    void collect(readTransfer(hash, quote.depositAddress), setTransfer);
    void collect(swapStatus(quote.depositAddress), setSwap);
    void collect(payoutsAround(height), setPayouts);
    return () => {
      isActive = false;
    };
  }, [quote, hash, height, attempt]);

  const retry = () => {
    setTransfer("reading");
    setSwap("reading");
    setPayouts("reading");
    setAttempt((count) => count + 1);
  };
  return { facts: { quote, transfer, swap, payouts }, retry };
}
