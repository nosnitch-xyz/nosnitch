import { Button, Column, Feedback, Row, Spinner, Text } from "@once-ui-system/core";
import { useSyncExternalStore } from "react";
import { CopyButton } from "../CopyButton.tsx";
import { Exposed } from "../Evidence.tsx";
import { formatTime, formatZec } from "../format.ts";
import { getWallets, subscribeToWallets, type Wallet } from "../lib/bnb-chain/index.ts";
import type { Invoice } from "../lib/invoice-link.ts";
import type { Price } from "../lib/one-click/index.ts";
import type { Payment } from "./payment.ts";
import { problemText } from "./problem.ts";
import type { Unpaid } from "./state.ts";

/** Does something for the visitor, then moves the focus to the result. */
export type Act = (action: () => unknown) => () => void;

function NoWallet() {
  return (
    <Column gap="16">
      <Text>
        We found no wallet in this browser. On a phone, copy this link and open it in the browser
        inside your wallet app. On a computer, open it in the browser that has your wallet
        extension.
      </Text>
      <CopyButton text={location.href} label="Copy invoice link" />
    </Column>
  );
}

function WalletButton({ wallet, onClick }: Readonly<{ wallet: Wallet; onClick: () => void }>) {
  return (
    <Button variant="secondary" onClick={onClick}>
      <Row as="span" gap="8" vertical="center">
        {wallet.icon && <img src={wallet.icon} alt="" width={20} height={20} />}
        <span>
          Connect <bdi>{wallet.name}</bdi>
        </span>
      </Row>
    </Button>
  );
}

function ChooseWallet({ connect }: Readonly<{ connect: (wallet: Wallet) => () => void }>) {
  const wallets = useSyncExternalStore(subscribeToWallets, getWallets);
  if (wallets.length === 0) return <NoWallet />;
  return (
    <Column gap="16">
      <Text>To pay, connect the wallet that has your USDT. Connecting sends no money.</Text>
      <Row gap="12" wrap>
        {wallets.map((wallet) => (
          <WalletButton key={wallet.id} wallet={wallet} onClick={connect(wallet)} />
        ))}
      </Row>
    </Column>
  );
}

function Offer({ price, amount }: Readonly<{ price: Price; amount: string }>) {
  const minutes = Math.ceil(price.seconds / 60);
  return (
    <>
      <Text>
        You pay {amount} USDT, and about {formatZec(price.amountOut)} arrives, usually within{" "}
        {minutes} minutes. 1Click’s fees are included. Your wallet adds a small network fee in BNB.
      </Text>
      <Text>
        Did you or someone else already pay in another browser? Then don’t pay again. It can take 40
        minutes until this page shows that payment.
      </Text>
    </>
  );
}

interface WalletSectionProps {
  state: Unpaid;
  invoice: Invoice;
  payment: Payment;
  act: Act;
}

export function WalletSection(props: Readonly<WalletSectionProps>) {
  const { state, invoice, payment, act } = props;
  const { wallet, problem, earlier } = state;
  const lastEarlier = earlier.at(-1);
  const isListed = problem?.problem === "listed";
  const canGoOn = wallet.status === "ready" || (wallet.status === "blocked" && !isListed);
  const canChoose = wallet.status === "none" || wallet.status === "connecting";

  if (wallet.status === "no-storage")
    return (
      <Feedback
        tone="warning"
        title="You can’t pay in this browser"
        description="It doesn’t let this page save anything. A payment takes a few minutes, and without a saved copy a closed tab could lose track of your money. Allow site data, leave private browsing, or open the link in another browser."
      />
    );
  return (
    <Column gap="16" fillWidth>
      {lastEarlier && (
        <Feedback
          tone="warning"
          title="This address was used before"
          description={`It received ${formatZec(lastEarlier.zatoshi)} on ${formatTime(lastEarlier.time)}, before this invoice was made. If that was the payment for this invoice, don’t pay again. If you aren’t sure, ask whoever sent you the link.`}
        />
      )}
      {problem && <Feedback tone="warning" description={problemText(problem)} />}
      {wallet.status === "connecting" && (
        <Row gap="12" vertical="center" role="status">
          <Spinner size="s" />
          <Text>Open your wallet and allow the connection.</Text>
        </Row>
      )}
      {canChoose && (
        <ChooseWallet connect={({ provider }) => act(() => payment.connect(provider))} />
      )}
      {"account" in wallet && (
        <Text style={{ overflowWrap: "anywhere" }}>
          Your account: <Exposed>{wallet.account}</Exposed>
        </Text>
      )}
      {wallet.status === "checking" && (
        <Row gap="12" vertical="center" role="status">
          <Spinner size="s" />
          <Text>Checking your account and the price…</Text>
        </Row>
      )}
      {wallet.status === "ready" && <Offer price={wallet.price} amount={invoice.amount} />}
      {canGoOn && (
        <Row gap="12" wrap>
          {wallet.status === "ready" ? (
            <Button onClick={act(() => payment.pay())}>{`Pay ${invoice.amount} USDT`}</Button>
          ) : (
            <Button onClick={act(() => payment.connect())}>Check again</Button>
          )}
          <Button
            variant="secondary"
            onClick={act(() => {
              payment.disconnect();
            })}
          >
            Use another wallet
          </Button>
        </Row>
      )}
    </Column>
  );
}
