import { equalBytes } from "@noble/curves/utils.js";
import { type MinedPayout, parseAddress } from "@nosnitch/zcash";
import { formatCount, formatTime, formatZec } from "../format.ts";
import {
  formatUsdt,
  parseUsdt,
  type Transfer,
  type TransferLookup,
} from "../lib/bnb-chain/index.ts";
import { isBadPrice, type Quote, type SwapStatus } from "../lib/one-click/index.ts";
import type { Receipt } from "../lib/receipt-link.ts";

/** What a public source said, or why there is nothing to judge. */
export type Answer<T> = T | "reading" | "unavailable";

export interface Facts {
  /** Null if 1Click's signature does not fit. */
  quote: Quote | null;
  transfer: Answer<TransferLookup>;
  /** What 1Click says about the deposit address. */
  swap: Answer<SwapStatus>;
  /** The bridge payouts of all blocks around the one in the receipt. */
  payouts: Answer<MinedPayout[]>;
}

export type Check<T> =
  | { status: "reading" | "unavailable" }
  /** Without a quote for this invoice there is nothing to compare with. */
  | { status: "skipped" }
  | { status: "failed"; reason: string }
  | { status: "passed"; fact: T };

export type SentUsdt = Transfer & { time: number };

export interface Checks {
  quote: Check<Quote>;
  transfer: Check<SentUsdt>;
  payout: Check<MinedPayout>;
}

export type Verdict = "reading" | "paid" | "failed" | "unfinished";

// `Invoice.created` comes from a clock that can be wrong, and nobody signed it.
const WRONG_CLOCK_S = 24 * 60 * 60;
// Payout times are estimated from blocks nearby. In 1,000 blocks of December 2026 the estimate was
// at most 8 minutes off.
const ESTIMATE_ERROR_S = 15 * 60;
// A payout takes minutes, and 1Click refunds a swap that takes longer than half an hour. The rest is
// room for a slow bridge.
const LONGEST_SWAP_S = 24 * 60 * 60;

// Zcash can replace its newest blocks after the receipt was made. The payout then moves to another
// block, usually the next one.
const NEARBY_BLOCKS = 10;

const failed = (reason: string) => ({ status: "failed", reason }) as const;

function judgeQuote(quote: Quote | null, { invoice }: Receipt): Check<Quote> {
  if (!quote)
    return failed(
      "1Click’s signature doesn’t fit this quote, so nothing shows that this deal is real.",
    );
  if (quote.from !== "USDT") return failed("1Click signed this quote for another kind of swap.");
  if (quote.recipient !== invoice.address)
    return failed("1Click signed this quote for another ZEC address, not the one in the invoice.");
  if (quote.amount !== parseUsdt(invoice.amount))
    return failed(
      `1Click signed this quote for ${formatUsdt(quote.amount)} USDT, but the invoice says ${invoice.amount} USDT.`,
    );
  if (isBadPrice(quote))
    return failed(
      `This quote pays out only ${String(Math.floor(quote.valueKept * 100))}% of the value of the USDT. About 98% is normal, so whoever asked for it may have added a fee for themselves.`,
    );
  return { status: "passed", fact: quote };
}

const NOT_SENT = {
  "not-found": "BNB Chain doesn’t know this transaction.",
  "not-mined": "This transaction isn’t part of BNB Chain yet.",
  failed: "This transaction failed, so it moved no USDT.",
  unrelated: "This transaction sent no USDT to the deposit address in the quote.",
};

function judgeTransfer(
  transfer: TransferLookup,
  quote: Quote,
  { invoice }: Receipt,
): Check<SentUsdt> {
  if (transfer.status !== "succeeded") return failed(NOT_SENT[transfer.status]);
  if (transfer.amount < quote.amount)
    return failed(
      `Only ${formatUsdt(transfer.amount)} of ${formatUsdt(quote.amount)} USDT reached the deposit address.`,
    );
  if (transfer.time < invoice.created - WRONG_CLOCK_S)
    return failed(
      `The USDT was sent on ${formatTime(transfer.time)}, before this invoice was made. It paid for something else.`,
    );
  return { status: "passed", fact: transfer };
}

/** Says why no ZEC can come from this swap, or returns null if 1Click paid it out. */
function whyNotSwapped({ status }: SwapStatus): string | null {
  if (status === "SUCCESS") return null;
  if (status === "REFUNDED")
    return "1Click sent the USDT back instead of exchanging it. Any ZEC in this block is from another payment.";
  if (status === "FAILED") return "1Click reports that this exchange failed.";
  return "1Click hasn’t finished this exchange.";
}

function judgePayout(
  payouts: MinedPayout[],
  quote: Quote,
  { invoice, height }: Receipt,
  sent: SentUsdt | null,
): Check<MinedPayout> {
  const address = parseAddress(invoice.address);
  const receiver = address?.kind === "shielded" ? address.orchard : null;
  const distance = (payout: MinedPayout) => Math.abs(payout.height - height);
  const candidates = payouts
    .filter((payout) => receiver && equalBytes(payout.receiver, receiver))
    .filter((payout) => distance(payout) <= NEARBY_BLOCKS)
    .sort((a, b) => distance(a) - distance(b));
  const payout = candidates.find(({ zatoshi }) => zatoshi >= quote.minAmountOut) ?? candidates[0];
  if (!payout)
    return failed(
      `Zcash has no payout to the invoice’s address in block ${formatCount(height)} or right around it.`,
    );
  if (payout.zatoshi < quote.minAmountOut)
    return failed(
      `Only ${formatZec(payout.zatoshi)} arrived. 1Click promised at least ${formatZec(quote.minAmountOut)}.`,
    );
  if (sent && payout.time < sent.time - ESTIMATE_ERROR_S)
    return failed("This ZEC arrived before the USDT was sent, so it is from another payment.");
  if (sent && payout.time > sent.time + LONGEST_SWAP_S)
    return failed(
      "This ZEC arrived more than a day after the USDT, so it is from another payment.",
    );
  return { status: "passed", fact: payout };
}

/** Compares the claims in a receipt with what the public sources say. */
export function judge(receipt: Receipt, facts: Facts): Checks {
  const { quote: opened, transfer, payouts } = facts;
  const quote = judgeQuote(opened, receipt);
  if (quote.status !== "passed")
    return { quote, transfer: { status: "skipped" }, payout: { status: "skipped" } };

  const sent: Check<SentUsdt> =
    typeof transfer === "string"
      ? { status: transfer }
      : judgeTransfer(transfer, quote.fact, receipt);
  // 1Click made this address, so "not found" says nothing about the payment.
  const isUnknown = typeof facts.swap === "object" && facts.swap.status === "NOT_FOUND";
  const swap = isUnknown ? "unavailable" : facts.swap;
  if (typeof swap === "string") return { quote, transfer: sent, payout: { status: swap } };
  const problem = whyNotSwapped(swap);
  if (problem) return { quote, transfer: sent, payout: failed(problem) };
  if (typeof payouts === "string") return { quote, transfer: sent, payout: { status: payouts } };
  // The time of the transfer decides whether the payout can belong to it.
  if (sent.status === "reading") return { quote, transfer: sent, payout: sent };
  const sentUsdt = sent.status === "passed" ? sent.fact : null;
  return { quote, transfer: sent, payout: judgePayout(payouts, quote.fact, receipt, sentUsdt) };
}

/** Sums up the checks. One failure decides, and only three passed checks mean "paid". */
export function verdictOf({ quote, transfer, payout }: Checks): Verdict {
  const statuses = [quote.status, transfer.status, payout.status];
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("reading")) return "reading";
  return statuses.every((status) => status === "passed") ? "paid" : "unfinished";
}
