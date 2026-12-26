import { useEffect, useState } from "react";
import { type SwapStatus, swapStatus } from "../lib/one-click/index.ts";

const POLL_MS = 10_000;
const FINAL = new Set<SwapStatus["status"]>(["SUCCESS", "REFUNDED", "FAILED"]);

interface Followed {
  /** The last answer, or null before the first one. */
  swap: SwapStatus | null;
  /** The last request got no answer. The next one follows by itself. */
  isFailing: boolean;
}

/** Asks 1Click again and again until the swap is over. */
export function useSwapStatus(depositAddress: string): Followed {
  const [followed, setFollowed] = useState<Followed>({ swap: null, isFailing: false });

  useEffect(() => {
    let isActive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      const swap = await swapStatus(depositAddress).catch(() => null);
      if (!isActive) return;
      setFollowed((last) => (swap ? { swap, isFailing: false } : { ...last, isFailing: true }));
      if (!swap || !FINAL.has(swap.status)) timer = setTimeout(() => void ask(), POLL_MS);
    };
    void ask();
    return () => {
      isActive = false;
      clearTimeout(timer);
    };
  }, [depositAddress]);

  return followed;
}
