import { Button, Column, Feedback, Input } from "@once-ui-system/core";
import { type SubmitEvent, useState } from "react";
import { type Price, previewSwap, type Swap } from "../lib/one-click/index.ts";
import { parseZec, recipientError, refundError, shortenRefund } from "./fields.ts";
import { PriceReview } from "./PriceReview.tsx";
import { RefundField } from "./RefundField.tsx";
import { problemText } from "./texts.ts";

const EMPTY = { amount: "", recipient: "", refund: "" };
const FIELDS = ["amount", "recipient", "refund"] as const;

/** The answer to one version of the form. It disappears as soon as a field changes. */
type Answer = { text: typeof EMPTY } & ({ swap: Swap; price: Price } | { problem: string });

export function CashOutForm() {
  const [text, setText] = useState(EMPTY);
  const [wasSubmitted, setWasSubmitted] = useState(false);
  const [asked, setAsked] = useState<typeof EMPTY | null>(null);
  const [lastAnswer, setLastAnswer] = useState<Answer | null>(null);

  const amount = parseZec(text.amount);
  const recipient = text.recipient.trim();
  const refundTo = text.refund.trim();
  const errors = {
    amount: amount ? null : "Enter an amount of ZEC with a point for decimals, like 0.25.",
    recipient: recipientError(recipient),
    refund: refundError(refundTo),
  };
  const visible = (field: (typeof FIELDS)[number]) =>
    wasSubmitted || (field !== "amount" && text[field]) ? errors[field] : null;
  const answer = lastAnswer?.text === text ? lastAnswer : null;
  const isLoading = asked === text && !answer;

  const edit = (field: keyof typeof EMPTY) => (value: string) => {
    setText((old) => ({ ...old, [field]: value }));
  };
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSubmitted(true);
    const invalid = FIELDS.find((field) => errors[field]);
    if (invalid) document.getElementById(invalid)?.focus();
    if (invalid || !amount || isLoading) return;
    setAsked(text);
    setLastAnswer(null);
    const swap: Swap = { from: "ZEC", amount, recipient, refundTo: shortenRefund(refundTo) };
    try {
      setLastAnswer({ text, swap, price: await previewSwap(swap) });
    } catch (reason) {
      setLastAnswer({ text, problem: problemText(reason) });
    }
  };

  return (
    <>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <Column gap="24">
          <Input
            id="amount"
            label="Amount in ZEC"
            description="Don’t cash out the exact amount of an invoice that was just paid. Anyone could match the two."
            value={text.amount}
            onValueChange={edit("amount")}
            error={visible("amount") !== null}
            errorMessage={visible("amount")}
            required
            focusRing
            inputMode="decimal"
            autoComplete="off"
          />
          <Input
            id="recipient"
            label="BNB Chain address for the USDT"
            description="A new address of your own is best, because anyone can see what arrives there. A deposit address of an exchange usually works, but it connects the cash-out to your account."
            value={text.recipient}
            onValueChange={edit("recipient")}
            error={visible("recipient") !== null}
            errorMessage={visible("recipient")}
            required
            focusRing
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <RefundField
            value={text.refund}
            onValueChange={edit("refund")}
            error={visible("refund")}
          />
          <Button type="submit" loading={isLoading}>
            See the price
          </Button>
          <div role="alert">
            {answer && "problem" in answer && (
              <Feedback tone="danger" title="No price yet" description={answer.problem} />
            )}
          </div>
        </Column>
      </form>
      {answer && "price" in answer && (
        <PriceReview
          swap={answer.swap}
          price={answer.price}
          isRefundShortened={answer.swap.refundTo !== refundTo}
        />
      )}
    </>
  );
}
