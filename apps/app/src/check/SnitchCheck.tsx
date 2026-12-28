import { parseAddress, parseViewingKey, type ViewingKey } from "@nosnitch/zcash";
import { Button, Column, Feedback, Input, Row, Spinner, Text } from "@once-ui-system/core";
import { useMemo, useState } from "react";
import { requestViewingKey } from "../lib/noir-wallet.ts";
import { NoirWalletButton } from "../NoirWalletButton.tsx";
import { Columns, Stack } from "../PageFrame.tsx";
import { PageIntro } from "../PageIntro.tsx";
import { useHistory } from "../useHistory.ts";
import { Coverage } from "./Coverage.tsx";
import { PayoutChart } from "./PayoutChart.tsx";
import { RecentPayouts } from "./RecentPayouts.tsx";
import { Result } from "./Result.tsx";
import { WalletResult } from "./WalletResult.tsx";

export function SnitchCheck() {
  const [text, setText] = useState("");
  // Never saved, so it is gone when the page closes.
  const [walletKey, setWalletKey] = useState<ViewingKey | null>(null);
  const { state, retry } = useHistory();
  const address = useMemo(() => parseAddress(text), [text]);
  const typedKey = useMemo(() => parseViewingKey(text), [text]);
  const viewingKey = walletKey ?? typedKey;
  const isInvalid = text.trim() !== "" && !address && !viewingKey;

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
            label="Your Zcash address or viewing key"
            description="Checked in your browser, and never sent anywhere. A viewing key (uview1… or uivk1…) checks all addresses of your wallet. It can’t spend."
            value={text}
            onValueChange={(value) => {
              setText(value);
              setWalletKey(null);
            }}
            error={isInvalid}
            errorMessage={
              isInvalid &&
              "This isn’t a valid Zcash address or viewing key. Check that you copied all of it."
            }
            focusRing
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <NoirWalletButton
            needsViewingKey
            onClick={async () => {
              setWalletKey(await requestViewingKey());
              setText("");
            }}
          >
            Check my whole NoirWallet
          </NoirWalletButton>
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
            {state.status === "ready" && viewingKey && (
              <WalletResult viewingKey={viewingKey} history={state.history} />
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
          {state.status === "ready" && !address && !viewingKey && (
            <RecentPayouts history={state.history} />
          )}
        </Stack>
      </Columns>
      {state.status === "ready" && <PayoutChart history={state.history} />}
    </>
  );
}
