import { WalletError } from "../lib/bnb-chain/index.ts";
import { OneClickError } from "../lib/one-click/index.ts";

const MESSAGES = {
  listed: "This account is on the Chainalysis sanctions list, so it can’t pay here.",
  "list-unclear":
    "We couldn’t check the sanctions list, so the payment can’t start. Check your connection and try again.",
  "too-little-usdt": "This account doesn’t have enough USDT on BNB Chain.",
  "price-changed":
    "The exchange rate just changed, so nothing was sent. Check the new amount of ZEC, then pay.",
  "bad-price":
    "1Click’s exchange rate is much worse than usual right now, so nothing was sent. Try again later.",
  expired: "The offer ran out before your wallet opened, so nothing was sent. Try again.",
  "not-saved":
    "This browser couldn’t save the payment, so nothing was sent. Without a saved copy, a closed tab could lose track of your money.",
  "not-searched":
    "We couldn’t check whether this invoice was paid in the meantime, so nothing was sent. Try again in a minute.",
  "other-tab": "This invoice is being paid in another tab. Go on there.",
  "nothing-arrived":
    "1Click received no USDT from your last try, so this invoice isn’t paid. If your wallet still shows that request, decline it before you pay again.",
  "deposit-found":
    "The USDT from your last try did arrive, but 1Click hasn’t picked it up yet. Don’t pay again. If this doesn’t change in a few minutes, ask 1Click’s support, and give them the address your wallet sent it to.",
  "transfer-failed":
    "Your last transfer failed on BNB Chain, so no USDT left your wallet. You can pay again.",
  unexpected: "Something went wrong, and nothing was sent. Try again.",
};

/** `message` is written for the user, like the one of a WalletError. */
export class PaymentError extends Error {
  override name = "PaymentError";
  readonly problem: keyof typeof MESSAGES;

  constructor(problem: keyof typeof MESSAGES, message = MESSAGES[problem]) {
    super(message);
    this.problem = problem;
  }
}

/** Why a payment did not start. In all of these cases nothing was sent. */
export type Problem = PaymentError | WalletError | OneClickError;

export function toProblem(error: unknown): Problem {
  const isKnown =
    error instanceof PaymentError || error instanceof WalletError || error instanceof OneClickError;
  return isKnown ? error : new PaymentError("unexpected");
}

const ONE_CLICK_MESSAGES: Record<OneClickError["problem"], string> = {
  "amount-too-low": "1Click doesn’t exchange amounts this small right now. Try again later.",
  "recipient-refused":
    "1Click refuses to pay this invoice’s address. Ask for a new invoice with a new address.",
  "refund-address-refused": "1Click doesn’t accept payments from this account.",
  "no-liquidity": "1Click can’t exchange this amount right now. Try again in a few minutes.",
  "rate-limited": "1Click is busy. Try again in a minute.",
  unreachable: "We couldn’t reach 1Click. Check your connection and try again.",
  unverified: "We couldn’t verify 1Click’s offer, so we didn’t use it. Try again.",
  unexpected: "1Click gave an answer we don’t understand. Try again.",
};

export function problemText(problem: Problem): string {
  return problem instanceof OneClickError
    ? `${ONE_CLICK_MESSAGES[problem.problem]} Nothing was sent.`
    : problem.message;
}
