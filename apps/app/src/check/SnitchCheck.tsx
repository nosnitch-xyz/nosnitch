import { parseAddress } from "@nosnitch/zcash";
import { Button, Column, Feedback, Input, Row, Spinner, Text } from "@once-ui-system/core";
import { useMemo, useState } from "react";
import { Columns, Stack } from "../PageFrame.tsx";
import { PageIntro } from "../PageIntro.tsx";
import { useHistory } from "../useHistory.ts";
import { Coverage } from "./Coverage.tsx";
import { PayoutChart } from "./PayoutChart.tsx";
import { RecentPayouts } from "./RecentPayouts.tsx";
import { Result } from "./Result.tsx";

export function SnitchCheck() {
  const [text, setText] = useState("");
  const { state, retry } = useHistory();
  const address = useMemo(() => parseAddress(text), [text]);
  const isInvalid = text.trim() !== "" && !address;

  return (
    <>
      <Columns>
        <Stack>
          <PageIntro title="See what your swaps say about you.">
            Swaps into shielded ZEC on NEAR Intents are paid out by a bridge. It locks each payout
            with a key everyone has, so anyone can read the amount and the address.
          </PageIntro>
          <Input
            id="address"
            label="Your Zcash address"
            description="Checked in your browser. Your address is never sent anywhere."
            value={text}
            onValueChange={(value) => {
              setText(value);
            }}
            error={isInvalid}
            errorMessage={
              isInvalid && "This isn’t a valid Zcash address. Check that you copied all of it."
            }
            focusRing
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
        </Stack>
        <Stack>
          <Column fillWidth gap="16" role="status">
            {state.status === "loading" && (
              <Row gap="12" vertical="center">
                <Spinner size="s" />
                <Text>Loading past payouts…</Text>
              </Row>
            )}
            {state.status === "ready" && (
              <Coverage history={state.history} newestBlocks={state.newestBlocks} />
            )}
            {state.status === "ready" && address && (
              <Result address={address} history={state.history} />
            )}
          </Column>
          {state.status === "failed" && (
            <Feedback
              tone="danger"
              title="We couldn’t load the past payouts"
              description="Check your connection, then try again."
            >
              <Button size="s" variant="secondary" onClick={retry}>
                Try again
              </Button>
            </Feedback>
          )}
          {state.status === "ready" && !address && <RecentPayouts history={state.history} />}
        </Stack>
      </Columns>
      {state.status === "ready" && <PayoutChart history={state.history} />}
    </>
  );
}
