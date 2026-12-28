import type { HistoryPayout } from "@nosnitch/zcash";
import { Button } from "@once-ui-system/core";
import { type ReactNode, useState } from "react";
import { formatCount } from "../format.ts";
import { Sheet } from "../Sheet.tsx";
import { PayoutList } from "./PayoutList.tsx";

const PREVIEW_LENGTH = 10;

type PublicPayoutsProps<T> = Readonly<{
  title: string;
  /** Oldest first. */
  payouts: T[];
  receiver?: (payout: T) => ReactNode;
  /** What the payouts say together. */
  children: ReactNode;
}>;

export function PublicPayouts<T extends HistoryPayout>(props: PublicPayoutsProps<T>) {
  const { title, payouts, receiver, children } = props;
  const [showsAll, setShowsAll] = useState(false);
  const newestFirst = payouts.toReversed();
  return (
    <Sheet tone="copy" title={title}>
      {children}
      <PayoutList
        payouts={showsAll ? newestFirst : newestFirst.slice(0, PREVIEW_LENGTH)}
        receiver={receiver}
      />
      {!showsAll && payouts.length > PREVIEW_LENGTH && (
        <Button
          variant="secondary"
          onClick={() => {
            setShowsAll(true);
          }}
        >
          {`Show all ${formatCount(payouts.length)}`}
        </Button>
      )}
      <span>
        You can’t undo this, but you can stop adding to it: use a new address for every swap.
      </span>
    </Sheet>
  );
}
