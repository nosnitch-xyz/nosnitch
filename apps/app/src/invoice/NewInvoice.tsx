import { orchardAddress } from "@nosnitch/zcash";
import { Button, Column, Input } from "@once-ui-system/core";
import { type SubmitEvent, useEffect, useRef, useState } from "react";
import { Redacted } from "../Evidence.tsx";
import { formatCount } from "../format.ts";
import { InvoiceSheet, type InvoiceText, PublicSheet } from "../InvoiceSheets.tsx";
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
import { saveInvoice } from "../lib/saved-invoices.ts";
import { rememberAddress } from "../lib/used-addresses.ts";
import { Columns, Stack } from "../PageFrame.tsx";
import { PageIntro } from "../PageIntro.tsx";
import { Fact } from "../Sheet.tsx";
import { AddressField } from "./AddressField.tsx";
import { InvoiceLink } from "./InvoiceLink.tsx";
import { MyInvoices, MyInvoicesLink } from "./MyInvoices.tsx";
import { useAddressCheck } from "./useAddressCheck.ts";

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

type DetailFieldsProps = Readonly<
  Pick<Invoice, "note" | "from"> & {
    edit: (field: "note" | "from") => (value: string) => void;
  }
>;

function DetailFields({ note, from, edit }: DetailFieldsProps) {
  return (
    <>
      <Input
        id="note"
        label="What it is for (optional)"
        value={note}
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
        value={from}
        onValueChange={edit("from")}
        maxLength={MAX_FROM_LENGTH}
        characterCount
        focusRing
        autoComplete="off"
      />
    </>
  );
}

/** What the client gets to see, and what everyone else does. It changes while the form is filled in. */
function Preview(invoice: InvoiceText) {
  return (
    <>
      <InvoiceSheet {...invoice} />
      <PublicSheet
        title="What anyone can read once it is paid"
        amount={invoice.amount}
        payer="your client’s wallet"
      >
        <Fact label="Your balance">
          <Redacted label="not public" />
        </Fact>
        <Fact label="Where the ZEC goes next">
          <Redacted label="not public" />
        </Fact>
      </PublicSheet>
    </>
  );
}

export default function NewInvoice() {
  const [text, setText] = useState(EMPTY);
  const [wasSubmitted, setWasSubmitted] = useState(false);
  const [made, setMade] = useState<{ invoice: Invoice; isSaved: boolean } | null>(null);
  const clockError = useClockError();

  const address = text.address.trim();
  // Many phone keyboards offer only a comma. With at most 2 decimals it can't be a thousands separator.
  const amount = text.amount.trim().replace(",", ".");
  const errors = { address: addressError(address), amount: amountError(amount) };
  const visibleErrors = {
    address: wasSubmitted || address ? errors.address : null,
    amount: wasSubmitted ? errors.amount : null,
  };

  const { orchard, check, history, retry } = useAddressCheck(address);
  const isChecking = check?.status === "checking";

  const edit = (field: keyof typeof EMPTY) => (value: string) => {
    setText((old) => ({ ...old, [field]: removeHidden(value) }));
    setMade(null);
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSubmitted(true);
    const invalid = (["address", "amount"] as const).find((field) => errors[field]);
    if (invalid) document.getElementById(invalid)?.focus();
    else if (orchard && !isChecking) {
      rememberAddress(orchard);
      const invoice = {
        // 1Click publishes the whole address. Another part of it could link this invoice to others.
        address: orchardAddress(orchard),
        amount,
        created: Math.floor((Date.now() - clockError.current) / 1000),
        from: text.from.trim(),
        note: text.note.trim(),
      };
      setMade({ invoice, isSaved: saveInvoice(invoice) });
    }
  };

  return (
    <>
      <Columns>
        <Stack>
          <PageIntro title="Get paid without oversharing.">
            Make a link for one payment. Your client pays in USDT, and you get shielded ZEC.
          </PageIntro>
          <MyInvoicesLink />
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
              <DetailFields note={text.note} from={text.from} edit={edit} />
              <Button type="submit" loading={isChecking} disabled={made !== null}>
                {check?.status === "used" || check?.status === "reused"
                  ? "Create link anyway"
                  : "Create link"}
              </Button>
            </Column>
          </form>
        </Stack>
        <Stack>
          {made && <InvoiceLink {...made} pastedAddress={address} />}
          <Preview
            address={orchard ? orchardAddress(orchard) : ""}
            amount={errors.amount ? "" : amount}
            from={text.from.trim()}
            note={text.note.trim()}
          />
        </Stack>
      </Columns>
      <MyInvoices history={history} retry={retry} />
    </>
  );
}
