import { orchardAddress, parseAddress } from "@nosnitch/zcash";
import { Button, Column, Input } from "@once-ui-system/core";
import { type SubmitEvent, useEffect, useMemo, useRef, useState } from "react";
import { formatCount } from "../format.ts";
import { serverTime } from "../lib/clock.ts";
import {
  addressError,
  amountError,
  type Invoice,
  MAX_FROM_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_USDT,
  MIN_USDT,
  removeHidden,
} from "../lib/invoice-link.ts";
import { PageIntro } from "../PageIntro.tsx";
import { useHistory } from "../useHistory.ts";
import { AddressField } from "./AddressField.tsx";
import { checkAddress } from "./address-check.ts";
import { InvoiceLink } from "./InvoiceLink.tsx";

const EMPTY = { address: "", amount: "", from: "", note: "" };

/**
 * How far this device's clock is ahead, in milliseconds. Payouts from before the invoice do not pay
 * it, so with a fast clock a paid invoice would look unpaid.
 */
function useClockError() {
  const error = useRef(0);
  useEffect(() => {
    serverTime().then(
      (time) => {
        error.current = Date.now() - time;
      },
      () => undefined, // without an answer, this device's clock has to do
    );
  }, []);
  return error;
}

export default function NewInvoice() {
  const [text, setText] = useState(EMPTY);
  const [wasSubmitted, setWasSubmitted] = useState(false);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const { state, retry } = useHistory();
  const clockError = useClockError();

  const address = text.address.trim();
  // Many phone keyboards offer only a comma. With at most 2 decimals it can't be a thousands separator.
  const amount = text.amount.trim().replace(",", ".");
  const errors = { address: addressError(address), amount: amountError(amount) };
  const visibleErrors = {
    address: wasSubmitted || address ? errors.address : null,
    amount: wasSubmitted ? errors.amount : null,
  };

  const orchard = useMemo(() => {
    const parsed = parseAddress(address);
    return parsed?.kind === "shielded" ? parsed.orchard : null;
  }, [address]);
  const check = useMemo(() => orchard && checkAddress(state, orchard), [orchard, state]);
  const isChecking = check?.status === "checking";

  const edit = (field: keyof typeof EMPTY) => (value: string) => {
    setText((old) => ({ ...old, [field]: removeHidden(value) }));
    setInvoice(null);
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSubmitted(true);
    const invalid = (["address", "amount"] as const).find((field) => errors[field]);
    if (invalid) document.getElementById(invalid)?.focus();
    else if (orchard && !isChecking)
      setInvoice({
        // 1Click publishes the whole address. Another part of it could link this invoice to others.
        address: orchardAddress(orchard),
        amount,
        created: Math.floor((Date.now() - clockError.current) / 1000),
        from: text.from.trim(),
        note: text.note.trim(),
      });
  };

  return (
    <>
      <PageIntro title="Get paid without oversharing.">
        Make a link for one payment. Your client pays in USDT, and you get shielded ZEC.
      </PageIntro>
      <form onSubmit={submit} noValidate>
        <Column gap="24">
          <AddressField
            value={text.address}
            onValueChange={edit("address")}
            error={visibleErrors.address}
            check={check}
            retry={retry}
          />
          <Input
            id="amount"
            label="Amount in USDT"
            description={`From ${formatCount(MIN_USDT)} to ${formatCount(MAX_USDT)} USDT.`}
            value={text.amount}
            onValueChange={edit("amount")}
            error={visibleErrors.amount !== null}
            errorMessage={visibleErrors.amount}
            required
            focusRing
            inputMode="decimal"
            autoComplete="off"
          />
          <Input
            id="note"
            label="What it is for (optional)"
            value={text.note}
            onValueChange={edit("note")}
            maxLength={MAX_NOTE_LENGTH}
            characterCount
            focusRing
            autoComplete="off"
          />
          <Input
            id="from"
            label="Your name (optional)"
            description="Your client sees this name. Nobody checks that it is yours."
            value={text.from}
            onValueChange={edit("from")}
            maxLength={MAX_FROM_LENGTH}
            characterCount
            focusRing
            autoComplete="off"
          />
          <Button type="submit" loading={isChecking}>
            {check?.status === "used" ? "Create link anyway" : "Create link"}
          </Button>
        </Column>
      </form>
      {invoice && <InvoiceLink key={invoice.created} invoice={invoice} pastedAddress={address} />}
    </>
  );
}
