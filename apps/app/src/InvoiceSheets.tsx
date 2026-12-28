import type { ReactNode } from "react";
import { Redacted } from "./Evidence.tsx";
import type { Invoice } from "./lib/invoice-link.ts";
import { Fact, Facts, Sheet } from "./Sheet.tsx";

/** An invoice that may not be finished yet. */
export type InvoiceText = Readonly<Pick<Invoice, "address" | "amount" | "from" | "note">>;

/** The invoice as the client sees it. */
export function InvoiceSheet({ address, amount, from, note }: InvoiceText) {
  return (
    <Sheet title="Invoice">
      <Facts>
        <Fact label="From">{from ? <bdi>{from}</bdi> : "No name given"}</Fact>
        {note && (
          <Fact label="For">
            <bdi>{note}</bdi>
          </Fact>
        )}
        <Fact label="Amount">{amount ? `${amount} USDT` : "Not set yet"}</Fact>
        <Fact label="Goes to" isLong={address !== ""}>
          {address ? <bdi>{address}</bdi> : "A new ZEC address"}
        </Fact>
      </Facts>
    </Sheet>
  );
}

type PublicSheetProps = Readonly<{
  title: string;
  amount: string;
  /** Whose wallet pays, seen from the reader. */
  payer: string;
  /** More facts. */
  children?: ReactNode;
}>;

/** What 1Click's explorer shows about a paid invoice. */
export function PublicSheet({ title, amount, payer, children }: PublicSheetProps) {
  return (
    <Sheet tone="copy" title={title}>
      <Facts>
        <Fact label="Amount">{amount ? `${amount} USDT` : "The full amount"}</Fact>
        <Fact label="Paid from">{payer}</Fact>
        <Fact label="Paid to">this invoice’s address</Fact>
        <Fact label="Name and note">
          <Redacted label="not public" />
        </Fact>
        {children}
      </Facts>
    </Sheet>
  );
}
