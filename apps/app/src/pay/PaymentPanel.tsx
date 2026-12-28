import { Button, Column, Heading, Row, SmartLink, Spinner, Text } from "@once-ui-system/core";
import type { ReactNode, Ref } from "react";
import { CopyButton } from "../CopyButton.tsx";
import type { Invoice } from "../lib/invoice-link.ts";
import { Panel } from "../Panel.tsx";
import { Steps } from "../Steps.tsx";
import { describe } from "./describe.tsx";
import type { Payment } from "./payment.ts";
import type { State } from "./state.ts";
import type { Act } from "./WalletSection.tsx";

function Receipt({ fragment }: Readonly<{ fragment: string | null }>) {
  if (!fragment)
    return <Text>We couldn’t make a receipt right now. Reload this page to try again.</Text>;
  const path = `/receipt#${fragment}`;
  return (
    <Row gap="12" wrap vertical="center">
      <Button href={path}>Open receipt</Button>
      <CopyButton text={location.origin + path} label="Copy receipt link" />
    </Row>
  );
}

type ActionsProps = Readonly<{ state: State; payment: Payment; act: Act }>;

function Actions({ state, payment, act }: ActionsProps) {
  const checkAgain = act(() => {
    payment.resume();
  });
  const forget = act(() => {
    payment.forget();
  });
  switch (state.step) {
    case "unknown":
      return <Button onClick={checkAgain}>Try again</Button>;
    case "unpaid":
      if (state.wallet.status !== "none") return null;
      return (
        <Button variant="secondary" onClick={checkAgain}>
          Check for a payment again
        </Button>
      );
    case "refunded":
      return <Button onClick={forget}>Start again</Button>;
    case "failed":
    case "paid":
      return (
        <Column gap="16">
          {state.step === "paid" && <Receipt fragment={state.receipt} />}
          <Text onBackground="neutral-medium">
            This browser remembers the payment, so that this link shows it again. On a shared
            computer, copy what you need, forget the payment, and clear the browser’s history.
          </Text>
          <Row>
            <Button variant="secondary" onClick={forget}>
              Forget this payment
            </Button>
          </Row>
        </Column>
      );
    default:
      return null;
  }
}

/** 1Click's own help, for the rare case that money is stuck there. */
function Support({ depositAddress }: Readonly<{ depositAddress: string }>) {
  return (
    <Column gap="12">
      <Text>
        Ask 1Click for help in the{" "}
        <SmartLink href="https://t.me/near_intents">NEAR Intents Telegram group</SmartLink>, and
        give them this deposit address:{" "}
        <span style={{ overflowWrap: "anywhere" }}>{depositAddress}</span>
      </Text>
      <Text>
        Never tell anyone your wallet’s recovery phrase, even if they say they are support.
      </Text>
      <CopyButton text={depositAddress} label="Copy deposit address" />
    </Column>
  );
}

// The last one is not called "Paid", so that nobody reads that word before it is true.
const STEPS = ["Connect", "Send", "Exchange", "Arrive"];

/** How many steps are done, or null while nothing is on its way to being paid. */
function stepsDone(state: State): number | null {
  switch (state.step) {
    case "unpaid":
      return state.wallet.status === "ready" ? 1 : 0;
    case "preparing":
    case "confirming":
      return 1;
    case "sent":
      return 2;
    case "delivering":
      return 3;
    case "paid":
      return STEPS.length;
    default:
      return null;
  }
}

interface PaymentPanelProps {
  ref: Ref<HTMLDivElement>;
  state: State;
  invoice: Invoice;
  payment: Payment;
  act: Act;
  children: ReactNode;
}

/** Shows one state. It stays in the page while the state changes, so that focus and announcements work. */
export function PaymentPanel(props: Readonly<PaymentPanelProps>) {
  const { ref, state, invoice, payment, act, children } = props;
  const { title, text, isBusy } = describe(state, invoice);
  const done = stepsDone(state);
  const needsHelp = state.step === "failed" || (state.step === "sent" && state.isLate);
  return (
    <Panel ref={ref} aria-labelledby="step-title">
      {done !== null && <Steps names={STEPS} done={done} />}
      <Column gap="12" role="status" fillWidth>
        <Row gap="12" vertical="center">
          {isBusy && <Spinner size="s" />}
          <Heading as="h2" id="step-title" textVariant="display-strong-xs">
            {title}
          </Heading>
        </Row>
        {text}
      </Column>
      {children}
      {needsHelp && <Support depositAddress={state.saved.quote.depositAddress} />}
      <Actions state={state} payment={payment} act={act} />
    </Panel>
  );
}
