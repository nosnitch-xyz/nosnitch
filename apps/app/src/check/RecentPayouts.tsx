import { type History, latestPayouts } from "@nosnitch/zcash";
import { Redacted } from "../Evidence.tsx";
import { Sheet } from "../Sheet.tsx";
import { PayoutList } from "./PayoutList.tsx";

const LIMIT = 6;

/** Shows that the leak is real, without exposing anyone's address again. */
export function RecentPayouts({ history }: Readonly<{ history: History }>) {
  return (
    <Sheet tone="copy" title="Latest payouts anyone can read">
      <PayoutList
        payouts={latestPayouts(history, LIMIT)}
        receiver={() => (
          <>
            {" to "}
            <Redacted label="an address we don’t show" />
          </>
        )}
      />
      <span>We cover the addresses here. The chain doesn’t.</span>
    </Sheet>
  );
}
