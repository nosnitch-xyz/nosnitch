import { Button, Column, Input } from "@once-ui-system/core";
import { type SubmitEvent, useState } from "react";
import { decodeInvoice, encodeInvoice } from "../lib/invoice-link.ts";
import { PageIntro } from "../PageIntro.tsx";

/** Takes a pasted invoice link. This is where a wallet app starts, because its link has no invoice. */
export function OpenInvoice({ isDamaged }: Readonly<{ isDamaged: boolean }>) {
  const [text, setText] = useState("");
  const [isWrong, setIsWrong] = useState(false);

  const open = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const invoice = decodeInvoice(text.slice(text.indexOf("#")));
    // The page shows the invoice as soon as the address has it.
    if (invoice) location.hash = encodeInvoice(invoice);
    else {
      setIsWrong(true);
      document.getElementById("link")?.focus();
    }
  };

  return (
    <Column gap="32" maxWidth="s">
      {isDamaged ? (
        <PageIntro title="This invoice link doesn’t work.">
          Part of it is missing or was changed on the way. Ask whoever sent it for the link again,
          and open all of it or paste it here.
        </PageIntro>
      ) : (
        <PageIntro title="Paste your invoice link.">
          It is the link you got from the person you want to pay. The invoice stays in this browser.
        </PageIntro>
      )}
      <form onSubmit={open} noValidate>
        <Column gap="24">
          <Input
            id="link"
            label="Invoice link"
            value={text}
            onValueChange={(value) => {
              setText(value);
              setIsWrong(false);
            }}
            error={isWrong}
            errorMessage={isWrong && "This isn’t a complete invoice link. Copy all of it again."}
            required
            focusRing
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <Button type="submit">Open invoice</Button>
        </Column>
      </form>
    </Column>
  );
}
