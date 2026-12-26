import { parseAddress } from "@nosnitch/zcash";
import { callOneClick, isRecord, OneClickError, toUnits } from "./client.ts";
import { isSigned, ONE_CLICK_KEY } from "./signature.ts";

/** Sends exactly `amount` of `from`, and pays out the other token. Amounts are in smallest units. */
export interface Swap {
  from: "USDT" | "ZEC";
  amount: bigint;
  recipient: string;
  /** Where the money goes back to if the swap fails: an address on the chain of `from`. */
  refundTo: string;
}

export interface Price {
  /** The expected payout, after all fees. */
  amountOut: bigint;
  /** The smallest payout. If 1Click cannot reach it, it refunds the deposit instead. */
  minAmountOut: bigint;
  /** Estimated time from the confirmed deposit to the payout. */
  seconds: number;
  /** The value of the payout as a share of the deposit's value, both in US dollars by 1Click. */
  valueKept: number;
}

export interface Quote extends Swap, Price {
  depositAddress: string;
  /** The signed quote as short text that is safe in a link. `openQuote` reads and checks it. */
  stored: string;
}

export interface FreshQuote extends Quote {
  /** Do not send after this time, in milliseconds since 1970 on this device's clock. */
  sendBefore: number;
  /** When 1Click starts to send a deposit back, in milliseconds since 1970 on its own clock. */
  refundStart: number;
}

const ASSETS = {
  USDT: "nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near",
  ZEC: "nep141:zec.omft.near",
};

// 1Click starts the refund at the deadline we ask for. 30 minutes leave time to confirm in a wallet,
// and keep the wait for a refund and the risk of a price move short.
const DEADLINE_MS = 30 * 60_000;
/** Time for the transfer to be mined. */
const MINING_MS = 5 * 60_000;

const PRICE_FIELDS = [
  "amountInFormatted",
  "amountInUsd",
  "amountOut",
  "amountOutFormatted",
  "amountOutUsd",
  "minAmountOut",
] as const;

/** The signed fields that differ between binding quotes, in the order of a stored quote. */
const STORED_FIELDS = [
  "amount",
  "recipient",
  "refundTo",
  ...PRICE_FIELDS,
  "depositAddress",
  "deadline",
  "timeWhenInactive",
  "timeEstimate",
  "refundFee",
  "withdrawFee",
  "timestamp",
] as const;
const SEPARATOR = "~";

/** The part of a request that is always the same. A change makes older stored quotes unreadable. */
function terms(from: Swap["from"], dry: boolean) {
  return {
    dry,
    swapType: "EXACT_INPUT",
    slippageTolerance: 100, // 1%
    originAsset: ASSETS[from],
    depositType: "ORIGIN_CHAIN",
    destinationAsset: ASSETS[from === "USDT" ? "ZEC" : "USDT"],
    refundType: "ORIGIN_CHAIN",
    recipientType: "DESTINATION_CHAIN",
  };
}

async function requestQuote({ from, amount, recipient, refundTo }: Swap, dry: boolean) {
  const deadline = new Date(Date.now() + DEADLINE_MS).toISOString();
  const request = { ...terms(from, dry), amount: amount.toString(), recipient, refundTo, deadline };
  const answer = await callOneClick("quote", request);
  const raw = JSON.stringify(answer);
  const { quote, signature, timestamp } = answer ?? {};
  if (!isRecord(quote) || typeof signature !== "string" || typeof timestamp !== "string")
    throw new OneClickError("unexpected", raw);
  return { request, quote, signature: signature.replace("ed25519:", ""), timestamp, raw };
}

function readPrice(quote: Record<string, unknown>): Price {
  const { amountOut, minAmountOut, timeEstimate, amountInUsd, amountOutUsd } = quote;
  const seconds = Number(timeEstimate);
  const valueKept = Number(amountOutUsd) / Number(amountInUsd);
  if (!Number.isFinite(seconds) || !Number.isFinite(valueKept))
    throw new OneClickError("unexpected", `Not a price: ${JSON.stringify(quote)}`);
  return { amountOut: toUnits(amountOut), minAmountOut: toUnits(minAmountOut), seconds, valueKept };
}

/**
 * Says whether a price is much worse than usual. Swaps of 20 USDT and more keep about 98% of their
 * value. Whoever asks for a quote can add a fee for themselves, and 1Click does not sign that part.
 */
export function isBadPrice({ valueKept }: Pick<Price, "valueKept">): boolean {
  return valueKept < 0.96;
}

function isDepositAddress(from: Swap["from"], address: string): boolean {
  return from === "USDT" ? /^0x[\da-f]{40}$/i.test(address) : parseAddress(address) !== null;
}

// Both checks below build the signed text from our own request, not from the copy in the answer. A
// signature on any other request, or on an input other than `amount`, therefore does not match.

/** Asks for a price without creating a deposit address. */
export async function previewSwap(swap: Swap): Promise<Price> {
  const { request, quote, signature, timestamp, raw } = await requestQuote(swap, true);
  const signed = {
    ...request,
    amountIn: request.amount,
    minAmountIn: request.amount,
    ...Object.fromEntries(PRICE_FIELDS.map((field) => [field, quote[field]])),
    timestamp,
  };
  if (!isSigned(signed, signature, ONE_CLICK_KEY)) throw new OneClickError("unverified", raw);
  return readPrice(quote);
}

/** Reads a stored quote without a network. Returns null if 1Click did not sign exactly this. */
export function openQuote(stored: string, publicKey = ONE_CLICK_KEY): Quote | null {
  const [from, signature, ...values] = stored.split(SEPARATOR);
  if (from !== "USDT" && from !== "ZEC") return null;
  if (signature === undefined || values.length !== STORED_FIELDS.length) return null;

  const fields = Object.fromEntries(STORED_FIELDS.map((field, i) => [field, values[i]])) as Record<
    (typeof STORED_FIELDS)[number],
    string
  >;
  const { amount, recipient, refundTo, depositAddress } = fields;
  const signed = {
    ...terms(from, false),
    ...fields,
    amountIn: amount,
    minAmountIn: amount,
    timeEstimate: Number(fields.timeEstimate),
  };
  if (!isSigned(signed, signature, publicKey) || !isDepositAddress(from, depositAddress))
    return null;
  return {
    from,
    amount: toUnits(amount),
    recipient,
    refundTo,
    ...readPrice(fields),
    depositAddress,
    stored,
  };
}

/** Asks for a binding quote. 1Click creates a deposit address, and a transfer to it starts the swap. */
export async function quoteSwap(swap: Swap, publicKey = ONE_CLICK_KEY): Promise<FreshQuote> {
  const { request, quote, signature, timestamp, raw } = await requestQuote(swap, false);
  const { amount, recipient, refundTo } = request;
  const all: Record<string, unknown> = { ...quote, amount, recipient, refundTo, timestamp };
  const values = STORED_FIELDS.map((field) => String(all[field]));
  const opened = openQuote([swap.from, signature, ...values].join(SEPARATOR), publicKey);

  const refundStart = Date.parse(request.deadline);
  // Money sent after the deadline in the answer may be lost, so it must not come before ours.
  const isOpenLongEnough = Date.parse(String(quote.deadline)) >= refundStart;
  if (!opened || !isOpenLongEnough) throw new OneClickError("unverified", raw);

  // Counted from 1Click's clock, because this device's clock can be wrong.
  const timeLeft = refundStart - Date.parse(timestamp);
  const sendBefore = Date.now() + timeLeft - opened.seconds * 1000 - MINING_MS;
  return { ...opened, sendBefore, refundStart };
}
