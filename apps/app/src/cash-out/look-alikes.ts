import { type History, type HistoryPayout, latestPayouts, payoutCount } from "@nosnitch/zcash";

const WEEK = 7 * 86_400;

/** The wallet takes its network fee from the same balance, so two amounts are never quite the same. */
function isAlike(amount: bigint, other: bigint): boolean {
  const difference = amount > other ? amount - other : other - amount;
  return difference * 100n <= other;
}

export interface OwnPayout extends HistoryPayout {
  /** What the invoice was for. */
  note: string;
}

export interface LookAlikes {
  /** The user's newest payout of about this size. */
  own: OwnPayout | null;
  /** Payouts of about this size to others, since the user's own or else in the last 7 days. */
  others: number;
  /** Payouts in the last 7 days that were at least half as large. */
  largerThanHalf: number;
}

/**
 * Compares the amount of a cash-out with the payouts that everyone can read. Only payouts since the user's
 * own count as others, because someone who guesses looks at the newest ones first.
 */
export function findLookAlikes(amount: bigint, history: History, own: OwnPayout[]): LookAlikes {
  const payouts = latestPayouts(history, payoutCount(history));
  const lastWeek = (payouts[0]?.time ?? 0) - WEEK;
  const [newest = null] = own
    .filter(({ zatoshi }) => isAlike(amount, zatoshi))
    .toSorted((a, b) => b.time - a.time);
  const since = newest?.time ?? lastWeek;
  const isOwn = (payout: HistoryPayout) =>
    own.some(({ height, zatoshi }) => height === payout.height && zatoshi === payout.zatoshi);
  return {
    own: newest,
    others: payouts.filter(
      (payout) => payout.time >= since && isAlike(amount, payout.zatoshi) && !isOwn(payout),
    ).length,
    largerThanHalf: payouts.filter(
      ({ zatoshi, time }) => time >= lastWeek && zatoshi * 2n >= amount,
    ).length,
  };
}
