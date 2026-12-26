import { SmartLink, Text } from "@once-ui-system/core";
import type { ReactNode } from "react";
import { Exposed } from "../Evidence.tsx";
import { formatCount, formatTime, formatZec } from "../format.ts";
import { formatUsdt } from "../lib/bnb-chain/index.ts";
import type { Invoice } from "../lib/invoice-link.ts";
import { type SavedPayment, windowEnd } from "./saved-payment.ts";
import type { Sent, State } from "./state.ts";

interface Description {
  title: string;
  text?: ReactNode;
  isBusy?: boolean;
}

const time = (ms: number) => formatTime(ms / 1000);

function CanClose() {
  return (
    <Text>
      You can close this page, and the payment goes on. Open the link again in this browser to see
      how far it is.
    </Text>
  );
}

function describeWaiting({ saved, transfer }: Sent): Description {
  const payAgain = `you can pay again after ${time(windowEnd(saved))}`;
  if (transfer === "replaced")
    return {
      title: "Your wallet replaced or cancelled the transfer",
      text: (
        <Text>
          If it only sped the transfer up, the payment shows up here by itself, so don’t pay again.
          If you cancelled it, {payAgain}.
        </Text>
      ),
    };
  if (!saved.hash)
    return {
      title: "Your wallet may have sent the USDT",
      text: (
        <Text>
          It didn’t tell us. If it still asks you to confirm, decline it. Then look at the activity
          in your wallet. A transfer shows up here by itself, so don’t pay again. If nothing was
          sent, {payAgain}.
        </Text>
      ),
    };
  return {
    title:
      transfer === "succeeded"
        ? "Your USDT has arrived at 1Click"
        : "Waiting for your USDT to arrive",
    text: (
      <>
        <Text>
          {transfer === "succeeded"
            ? "Next, 1Click confirms the deposit."
            : "Your wallet accepted the transfer. Next, BNB Chain and 1Click confirm it."}{" "}
          That usually takes less than a minute.
        </Text>
        <CanClose />
      </>
    ),
  };
}

function describeSwap(state: Sent, invoice: Invoice): Description {
  const { saved, swap } = state;
  if (!swap || swap.status === "NOT_FOUND" || swap.status === "PENDING_DEPOSIT")
    return describeWaiting(state);
  if (swap.status === "INCOMPLETE_DEPOSIT") {
    const deposited = swap.deposited ?? 0n;
    return {
      title: "Too little USDT arrived",
      text: (
        <Text>
          {formatUsdt(deposited)} of {invoice.amount} USDT arrived, so{" "}
          {formatUsdt(saved.quote.amount - deposited)} is missing. Don’t send the rest. 1Click sends
          the USDT back to your wallet by itself, minus a fee, and then you can pay again here.
        </Text>
      ),
    };
  }
  return {
    title: "1Click is exchanging your USDT",
    text: (
      <>
        <Text>Next, it sends ZEC to this invoice’s address. That usually takes a few minutes.</Text>
        <CanClose />
      </>
    ),
  };
}

function TransferLink({ hash }: Readonly<Pick<SavedPayment, "hash">>) {
  if (!hash) return null;
  return (
    <SmartLink href={`https://bscscan.com/tx/${hash}`}>See your transfer on BscScan</SmartLink>
  );
}

function describeSent(state: Sent, invoice: Invoice): Description {
  const { title, text } = describeSwap(state, invoice);
  return {
    title,
    isBusy: true,
    text: (
      <>
        {text}
        {state.isStale && (
          <Text>
            We can’t reach 1Click right now. We keep trying, and your payment is not affected.
          </Text>
        )}
        {state.isLate && <Text>This takes longer than it should.</Text>}
        <TransferLink hash={state.saved.hash} />
      </>
    ),
  };
}

function describeConfirming({ quote, sendBefore }: SavedPayment): Description {
  return {
    title: "Confirm the transfer in your wallet",
    isBusy: true,
    text: (
      <>
        <Text>
          Your wallet asks you to send exactly {formatUsdt(quote.amount)} USDT to 1Click’s one-time
          address for this invoice:{" "}
          <span style={{ overflowWrap: "anywhere" }}>{quote.depositAddress}</span>
        </Text>
        <Text>
          Check that it shows the same amount and address. Confirm before {time(sendBefore)}, or
          decline it and start again.
        </Text>
      </>
    ),
  };
}

function describePaidBefore(
  { payouts }: Extract<State, { step: "paid-before" }>,
  invoice: Invoice,
): Description {
  return {
    title: "A payment for this invoice has arrived",
    text: (
      <>
        {payouts.map(({ zatoshi, height, time: seconds }, i) => (
          // Two payouts can share a block and an amount, so the position is part of the key.
          <Text key={`${String(height)}-${String(i)}`}>
            <Exposed>{formatZec(zatoshi)}</Exposed> arrived at its address on {formatTime(seconds)}.
          </Text>
        ))}
        <Text>
          The address was made for this invoice, so whatever arrives there counts as its payment.
          Zcash shows the amount in ZEC only. If you are the one getting paid, check that it is
          worth about {invoice.amount} USDT.
        </Text>
      </>
    ),
  };
}

/** Says in words what a state means, and what happens next. */
export function describe(state: State, invoice: Invoice): Description {
  switch (state.step) {
    case "searching":
      return { title: "Checking whether this invoice is paid…", isBusy: true };
    case "unknown":
      return {
        title: "We can’t tell whether this invoice is paid",
        text: (
          <Text>
            We couldn’t read the newest payouts on Zcash. Paying now could mean paying twice, so
            please wait until the check works.
          </Text>
        ),
      };
    case "paid-before":
      return describePaidBefore(state, invoice);
    case "unreadable":
      return {
        title: "This browser already saved a payment for this address",
        text: (
          <Text>
            It doesn’t fit this link, so you may have paid already and can’t pay here again. Look at
            the activity in your wallet. If no USDT was sent, ask for an invoice with a new address.
          </Text>
        ),
      };
    case "unpaid":
      return {
        title: "No payment has arrived yet",
        text: state.wallet.status === "none" && (
          <Text>If you are the one getting paid, open this link again later.</Text>
        ),
      };
    case "preparing":
      return {
        title: "Getting the payment ready…",
        isBusy: true,
        text: <Text>Your wallet opens in a moment. Keep this page open.</Text>,
      };
    case "confirming":
      return describeConfirming(state.saved);
    case "sent":
      return describeSent(state, invoice);
    case "delivering":
      return {
        title: "1Click has sent the ZEC",
        isBusy: true,
        text: (
          <>
            <Text>
              We don’t see it on Zcash yet. A new block can take a few minutes. The invoice counts
              as paid once the payout is there.
            </Text>
            {state.isStale && (
              <Text>We can’t reach the Zcash network right now. We keep trying.</Text>
            )}
            <CanClose />
          </>
        ),
      };
    case "paid":
      return {
        title: "Paid",
        text: (
          <Text>
            <Exposed>{formatZec(state.payout.zatoshi)}</Exposed> arrived at this invoice’s address
            on {formatTime(state.payout.time)}. We found the payout in Zcash block{" "}
            {formatCount(state.payout.height)}.
          </Text>
        ),
      };
    case "refunded":
      return {
        title: "Not paid: your USDT was sent back",
        text: (
          <Text>
            1Click couldn’t finish the exchange.{" "}
            {state.refunded ? `${formatUsdt(state.refunded)} USDT is` : "The USDT is"} back in your
            wallet, after 1Click’s fee for the refund.
          </Text>
        ),
      };
    case "failed":
      return {
        title: "Not paid: the exchange failed",
        text: (
          <Text>
            1Click reports an error, and doesn’t say where your USDT is now. Don’t pay again before
            you know.
          </Text>
        ),
      };
  }
}
