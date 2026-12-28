import type { HistoryPayout } from "@nosnitch/zcash";
import type { ReactNode } from "react";
import { formatCount, formatTime, formatZec } from "../format.ts";
import styles from "./payouts.module.css";

const EXPLORER_BLOCK_URL = "https://blockchair.com/zcash/block/";

interface PayoutListProps<T> {
  payouts: T[];
  /** Shown after the amount of every payout. */
  receiver?: (payout: T) => ReactNode;
}

export function PayoutList<T extends HistoryPayout>(props: Readonly<PayoutListProps<T>>) {
  const { payouts, receiver } = props;
  return (
    <ul className={styles.list}>
      {payouts.map((payout, i) => (
        // Two payouts can share a block and an amount, so the position is part of the key.
        <li key={`${String(payout.height)}-${String(i)}`}>
          <span className={styles.amount}>
            {formatZec(payout.zatoshi)}
            {receiver?.(payout)}
          </span>
          <span className={styles.when}>
            {formatTime(payout.time)} ·{" "}
            <a href={`${EXPLORER_BLOCK_URL}${String(payout.height)}`}>
              Block {formatCount(payout.height)}
            </a>
          </span>
        </li>
      ))}
    </ul>
  );
}
