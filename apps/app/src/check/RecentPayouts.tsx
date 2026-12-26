import { type History, latestPayouts, payoutCount } from "@nosnitch/zcash";
import { Column, Heading, Text } from "@once-ui-system/core";
import { Redacted } from "../Evidence.tsx";
import { formatCount } from "../format.ts";
import { PayoutList } from "./PayoutList.tsx";

const LIMIT = 5;

/** Shows that the leak is real, without exposing anyone's address again. */
export function RecentPayouts({ history }: Readonly<{ history: History }>) {
  return (
    <Column as="section" gap="16" fillWidth>
      <Heading as="h2" textVariant="display-strong-xs">
        Latest payouts anyone can read
      </Heading>
      <Text onBackground="neutral-medium">
        We cover the addresses here. The chain doesn’t. So far {formatCount(payoutCount(history))}{" "}
        payouts are public.
      </Text>
      <PayoutList
        payouts={latestPayouts(history, LIMIT)}
        receiver={
          <>
            {" to "}
            <Redacted label="an address we don’t show" />
          </>
        }
      />
    </Column>
  );
}
