import { type History, latestPayouts } from "@nosnitch/zcash";
import { Feedback, Text } from "@once-ui-system/core";
import { formatTime } from "../format.ts";
import type { HistoryState } from "../useHistory.ts";

type CoverageProps = Readonly<{
  history: History;
  newestBlocks: Extract<HistoryState, { status: "ready" }>["newestBlocks"];
}>;

/** Says when the newest payouts are not part of the answer yet. */
export function Coverage({ history, newestBlocks }: CoverageProps) {
  if (newestBlocks === "included") return null;
  if (newestBlocks === "reading")
    return <Text onBackground="neutral-medium">Adding the newest payouts…</Text>;
  const [last] = latestPayouts(history, 1);
  const covered = last ? ` This covers payouts up to ${formatTime(last.time)}.` : "";
  return (
    <Feedback
      tone="warning"
      title="The newest payouts are missing"
      description={`We couldn’t reach the Zcash network.${covered} Reload the page to try again.`}
    />
  );
}
