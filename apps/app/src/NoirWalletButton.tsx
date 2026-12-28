import { Button, Row, Text } from "@once-ui-system/core";
import { useState, useSyncExternalStore } from "react";
import { WalletError } from "./lib/bnb-chain/index.ts";
import { hasNoirWallet, subscribeToNoirWallet } from "./lib/noir-wallet.ts";

type NoirWalletButtonProps = Readonly<{
  children: string;
  /** Asks the wallet for something. */
  onClick: () => Promise<void>;
}>;

/** Shows nothing if this browser doesn't have NoirWallet. */
export function NoirWalletButton({ children, onClick }: NoirWalletButtonProps) {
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
  );
}
