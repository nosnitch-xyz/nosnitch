import { formatZec } from "../format.ts";
import { formatUsdt, WalletError } from "../lib/bnb-chain/index.ts";
import { OneClickError, type Problem, type SwapStatus } from "../lib/one-click/index.ts";
import { type CashOut, NotSavedError, type Stage } from "./cash-out.ts";

export const SUPPORT_URL = "https://t.me/near_intents";

// Rounded down, because "at least" must stay true.
const usdt = new Intl.NumberFormat("en", { maximumFractionDigits: 2, roundingMode: "trunc" });
const clock = new Intl.DateTimeFormat("en", { timeStyle: "short" });

export function showUsdt(amount: bigint): string {
  return `${usdt.format(formatUsdt(amount) as Intl.StringNumericLiteral)} USDT`;
}

const PROBLEMS: Record<Problem, string> = {
  "amount-too-low": "This amount is too small to swap. Enter a larger one.",
  "recipient-refused": "1Click doesn’t accept this BNB Chain address. Enter another one.",
  "refund-address-refused": "1Click doesn’t accept this refund address. Enter another one.",
  "no-liquidity": "Nobody offers this swap right now. Try a smaller amount, or come back later.",
  "rate-limited": "1Click got too many requests from your network. Wait a minute and try again.",
  unreachable: "We can’t reach 1Click. Check your connection and try again.",
  unverified: "The answer isn’t signed by 1Click, so we don’t show it. Try again later.",
  unexpected: "1Click gave an answer that we don’t understand. Try again later.",
};

/** Says what went wrong and what to do next. */
export function problemText(error: unknown): string {
  if (error instanceof NotSavedError)
    return "Your browser didn’t save this cash-out, so we stopped. Allow this site to store data and try again.";
  if (error instanceof WalletError) return error.message;
  if (!(error instanceof OneClickError)) return "Something went wrong. Reload the page.";
  return error.problem === "amount-too-low" && error.minimum
    ? `This amount is too small to swap. Send at least ${formatZec(error.minimum)}.`
    : PROBLEMS[error.problem];
}

interface StageText {
  title: string;
  body: string;
}

const FIXED = {
  checking: {
    title: "Asking 1Click about this cash-out…",
    body: "Don’t send any ZEC before the answer is here.",
  },
  "in-wallet": {
    title: "Confirm the payment in NoirWallet",
    body: "NoirWallet then builds the transaction, which can take a few minutes. Don’t pay in another way in the meantime.",
  },
  "in-wallet-too-late": {
    title: "Time is up. Don’t confirm in NoirWallet any more",
    body: "Decline the payment there. If you confirmed it already, we keep following it here.",
  },
  unconfirmed: {
    title: "Did NoirWallet send your ZEC?",
    body: "It didn’t confirm the payment, but the ZEC may be on its way. Look at the activity in NoirWallet, and don’t pay again unless nothing was sent. We keep checking.",
  },
  sent: {
    title: "NoirWallet sent your ZEC",
    body: "Now Zcash has to confirm it, which takes a few minutes. You can close this page and come back to it in this browser.",
  },
  arriving: {
    title: "1Click sees your ZEC",
    body: "It waits until Zcash has confirmed the payment. Then the swap starts. You don’t have to do anything.",
  },
  swapping: {
    title: "1Click is swapping your ZEC",
    body: "The USDT comes next. You don’t have to do anything.",
  },
  failed: {
    title: "1Click reports that this swap failed",
    body: "Copy the deposit address below, and ask 1Click’s support where your ZEC is. This page forgets the address when you start a new cash-out. Don’t send more ZEC to it.",
  },
  unknown: {
    title: "1Click doesn’t know this deposit address",
    body: "Don’t send ZEC to it. If you already did, give the address to 1Click’s support.",
  },
} satisfies Partial<Record<Stage, StageText>>;

function doneText(amountOut: bigint | null, refunded: bigint | null): StageText {
  return {
    title: amountOut ? `1Click paid out ${showUsdt(amountOut)}` : "1Click paid out your USDT",
    body: refunded
      ? `More ZEC arrived than this quote needed, so ${formatZec(refunded)} went back to your refund address.`
      : "It went to your BNB Chain address. This cash-out is complete.",
  };
}

/** Says what happened and what comes next. */
export function stageText(
  stage: Stage,
  { quote, sendBefore }: Pick<CashOut, "quote" | "sendBefore">,
  swap: SwapStatus | null,
): StageText {
  const { deposited, amountOut, refunded } =
    swap && swap.status !== "NOT_FOUND"
      ? swap
      : { deposited: null, amountOut: null, refunded: null };
  switch (stage) {
    case "send":
      return {
        title: `Send exactly ${formatZec(quote.amount)} before ${clock.format(sendBefore)}`,
        body: "If less arrives, there is no swap, and all of it comes back to your refund address. If more arrives, the rest comes back. Each return costs a network fee.",
      };
    case "too-late":
      return {
        title: "Time is up. Don’t send any more ZEC",
        body: "ZEC that you send now would arrive too late for this price. If you already sent it, we keep following it here: it is swapped, or it comes back to your refund address.",
      };
    case "too-little":
      return {
        title: "Too little ZEC arrived",
        body: `${deposited ? formatZec(deposited) : "Less"} of ${formatZec(quote.amount)} arrived, so there is no swap. Don’t send the rest. 1Click returns what arrived to your refund address, minus a network fee, about 30 minutes after you got the deposit address.`,
      };
    case "done":
      return doneText(amountOut, refunded);
    case "refunded":
      return {
        title: "The swap didn’t happen, and your ZEC came back",
        body: `1Click returned ${refunded ? formatZec(refunded) : "it"} to your refund address, after its network fee. You can start again with a new price.`,
      };
    default:
      return FIXED[stage];
  }
}
