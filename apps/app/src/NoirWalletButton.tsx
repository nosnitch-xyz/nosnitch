import { Button, Column, Row, Text } from "@once-ui-system/core";
import { useState, useSyncExternalStore } from "react";
import { WalletError } from "./lib/bnb-chain/index.ts";
import { hasNoirWallet, subscribeToNoirWallet } from "./lib/noir-wallet.ts";

type NoirWalletButtonProps = Readonly<{
  children: string;
  /** Explains what the wallet warns about when it is asked for a viewing key. */
  needsViewingKey?: boolean;
  /** Asks the wallet for something. */
  onClick: () => Promise<void>;
}>;

/** Shows nothing if this browser doesn't have NoirWallet. */
export function NoirWalletButton(props: NoirWalletButtonProps) {
  const { children, needsViewingKey = false, onClick } = props;
  const isInstalled = useSyncExternalStore(subscribeToNoirWallet, hasNoirWallet);
  const [isAsking, setIsAsking] = useState(false);
  const [problem, setProblem] = useState("");
  if (!isInstalled) return null;

  const ask = async () => {
    setIsAsking(true);
    setProblem("");
    try {
      await onClick();
    } catch (reason) {
      setProblem(
        reason instanceof WalletError ? reason.message : "Something went wrong. Reload the page.",
      );
    }
    setIsAsking(false);
  };

  return (
    <Column gap="12">
      <Row gap="12" vertical="center" wrap>
        <Button
          type="button"
          size="s"
          variant="secondary"
          loading={isAsking}
          onClick={() => void ask()}
        >
          {children}
        </Button>
        <Text role="status">{isAsking ? "Confirm in NoirWallet." : problem}</Text>
      </Row>
      {needsViewingKey && (
        <Text textVariant="body-default-s" onBackground="neutral-weak">
          NoirWallet warns you first, because its viewing key shows all your payments. The key can’t
          spend, and it stays in this page until you close it.
        </Text>
      )}
    </Column>
  );
}
