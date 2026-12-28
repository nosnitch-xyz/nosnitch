import type { HistoryPayout } from "@nosnitch/zcash";
import type { ReactNode } from "react";
import { formatCount, formatTime, formatZec } from "../format.ts";
import styles from "./payouts.module.css";

const EXPLORER_BLOCK_URL = "https://blockchair.com/zcash/block/";

interface PayoutListProps {
  payouts: HistoryPayout[];
  /** Shown after the amount of every payout. */
  receiver?: ReactNode;
}

export function PayoutList({ payouts, receiver }: Readonly<PayoutListProps>) {
  return (
    <ul className={styles.list}>
      {payouts.map(({ zatoshi, height, time }, i) => (
        // Two payouts can share a block and an amount, so the position is part of the key.
        <li key={`${String(height)}-${String(i)}`}>
          <span className={styles.amount}>
            {formatZec(zatoshi)}
            {receiver}
          </span>
          <span className={styles.when}>
            {formatTime(time)} ·{" "}
            <a href={`${EXPLORER_BLOCK_URL}${String(height)}`}>Block {formatCount(height)}</a>
          </span>
        </li>
      ))}
    </ul>
  );
}
