import { Button, Row, SmartLink, Spinner } from "@once-ui-system/core";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CopyButton } from "../CopyButton.tsx";
import { formatCount, formatDay, formatTime, formatZec } from "../format.ts";
import {
  getSavedInvoices,
  readInvoices,
  removeInvoice,
  type SavedInvoice,
  subscribeToInvoices,
} from "../lib/saved-invoices.ts";
import { Sheet } from "../Sheet.tsx";
import type { HistoryState } from "../useHistory.ts";
import { type Arrival, arrivalOf } from "./arrivals.ts";
import styles from "./my-invoices.module.css";

const NOT_ARRIVED = {
  checking: "Checking…",
  unknown: "We couldn’t check",
  none: "Nothing yet",
  shared: "ZEC arrived, but another invoice here has the same address",
};

function describeArrival(arrival: Arrival): string {
  return arrival.status === "arrived"
    ? `${formatZec(arrival.zatoshi)} arrived, ${formatTime(arrival.time)}`
    : NOT_ARRIVED[arrival.status];
}

/** Says how many invoices got something, and how much that is together. */
function summary(arrivals: Arrival[]): string {
  const arrived = arrivals.filter((arrival) => arrival.status === "arrived");
  const total = arrived.reduce((sum, { zatoshi }) => sum + zatoshi, 0n);
  const count = `ZEC arrived for ${formatCount(arrived.length)} of ${formatCount(arrivals.length)}`;
  return total > 0n ? `${count}, ${formatZec(total)} in total.` : `${count}.`;
}

type RowProps = Readonly<{ invoice: SavedInvoice; arrival: Arrival; onRemove: () => void }>;

function InvoiceRow({ invoice, arrival, onRemove }: RowProps) {
  const [isAsking, setIsAsking] = useState(false);
  const path = `/pay#${invoice.fragment}`;
  return (
    <li>
      <span className={styles.what}>
        <a href={path}>
          <bdi>{invoice.note || "Invoice without a note"}</bdi>
        </a>
        <small>Made {formatDay(invoice.created)}</small>
      </span>
      <span className={styles.amount}>{invoice.amount} USDT</span>
      <span className={arrival.status === "arrived" ? styles.arrived : undefined}>
        {describeArrival(arrival)}
      </span>
      <Row gap="8" wrap vertical="center" className={styles.actions}>
        <CopyButton text={location.origin + path} label="Copy link" />
        {/* The same button both times, so a double click changes nothing. */}
        <Button
          variant="tertiary"
          onClick={() => {
            setIsAsking(!isAsking);
          }}
        >
          {isAsking ? "Keep" : "Remove"}
        </Button>
      </Row>
      <span role="status" className={styles.question}>
        {isAsking &&
          "Remove it from this list? The invoice stays valid: anyone with the link can still pay."}
      </span>
      {isAsking && (
        // On its own row, because next to "Keep" it would be right under the pointer.
        <Button variant="secondary" onClick={onRemove} className={styles.confirm}>
          Yes, remove
        </Button>
      )}
    </li>
  );
}

function useMyInvoices(): SavedInvoice[] {
  const saved = useSyncExternalStore(subscribeToInvoices, getSavedInvoices);
  return useMemo(() => readInvoices(saved), [saved]);
}

/** Leads to the list, which is far down the page. */
export function MyInvoicesLink() {
  const count = useMyInvoices().length;
  return (
    count > 0 && <SmartLink href="#your-invoices">Your invoices ({formatCount(count)})</SmartLink>
  );
}

type MyInvoicesProps = Readonly<{ history: HistoryState; retry: () => void }>;

/** The invoices made in this browser, and what arrived for each. */
export function MyInvoices({ history, retry }: MyInvoicesProps) {
  const invoices = useMyInvoices();
  const arrivals = useMemo(
    () => invoices.map((invoice) => arrivalOf(invoice, invoices, history)),
    [invoices, history],
  );
  const section = useRef<HTMLDivElement>(null);
  if (invoices.length === 0) return null;

  const isChecking =
    history.status === "loading" ||
    (history.status === "ready" && history.newestBlocks === "reading");
  return (
    <div ref={section} id="your-invoices" tabIndex={-1} className="focus-ring">
      <Sheet title="Your invoices">
        <Row gap="12" wrap vertical="center" horizontal="between">
          <span role="status">
            {isChecking ? "Looking for payouts on this device…" : summary(arrivals)}
          </span>
          {isChecking ? (
            <Spinner size="s" />
          ) : (
            <Button variant="secondary" size="s" onClick={retry}>
              Check again
            </Button>
          )}
        </Row>
        {arrivals.some(({ status }) => status === "arrived") && (
          <span>
            It went to your wallet as shielded ZEC, and its price moves. Keep it there, or{" "}
            <a href="/cash-out">turn some of it into USDT</a>.
          </span>
        )}
        <ul className={styles.list}>
          {invoices.map((invoice, index) => (
            <InvoiceRow
              key={invoice.fragment}
              invoice={invoice}
              arrival={arrivals[index] ?? { status: "checking" }}
              onRemove={() => {
                section.current?.focus();
                removeInvoice(invoice.fragment);
              }}
            />
          ))}
        </ul>
        <span>
          Only this browser has this list. If you clear its data, the list is gone. On a shared
          computer, remove what others shouldn’t see.
        </span>
      </Sheet>
    </div>
  );
}
