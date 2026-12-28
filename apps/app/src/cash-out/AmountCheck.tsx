import { Feedback, Text } from "@once-ui-system/core";
import { useMemo, useSyncExternalStore } from "react";
import { formatCount, formatTime, formatZec } from "../format.ts";
import { payoutsFor } from "../invoice/arrivals.ts";
import { getSavedInvoices, readInvoices, subscribeToInvoices } from "../lib/saved-invoices.ts";
import type { HistoryState } from "../useHistory.ts";
import { findLookAlikes, type LookAlikes, type OwnPayout } from "./look-alikes.ts";

/** With so many others, a guess is mostly wrong. */
const MANY = 10;

function describeOthers(count: number): string {
  if (count === 0) return "no other public payout had about this size";
  if (count === 1) return "only 1 other public payout had about this size";
  return `${count < MANY ? "only " : ""}${formatCount(count)} other public payouts had about this size`;
}

function OwnMatch({ own, others, largerThanHalf }: LookAlikes & { own: OwnPayout }) {
  const isEasy = others < MANY;
  return (
    <Feedback
      tone={isEasy ? "warning" : "info"}
      title={
        own.note
          ? `This looks like your invoice “${own.note}”`
          : "This looks like an invoice of yours"
      }
      description={`${formatZec(own.zatoshi)} arrived for it on ${formatTime(own.time)}. Since then, ${describeOthers(others)}${
        isEasy ? ", so anyone could connect the two." : "."
      } Another amount is harder to match. Half of it could come from any of ${formatCount(largerThanHalf)} payouts in the last 7 days.`}
    />
  );
}

function describeWeek(others: number): string {
  if (others === 0)
    return "No public payout in the last 7 days had about this size, so the amount points to none of them.";
  return others === 1
    ? "One public payout in the last 7 days had about this size. If it was yours, choose another amount."
    : `${formatCount(others)} public payouts in the last 7 days had about this size. If one of them was yours, choose another amount.`;
}

function useOwnPayouts(history: HistoryState): OwnPayout[] {
  const saved = useSyncExternalStore(subscribeToInvoices, getSavedInvoices);
  return useMemo(
    () =>
      readInvoices(saved).flatMap((invoice) =>
        payoutsFor(invoice, history).map((payout) => ({ ...payout, note: invoice.note })),
      ),
    [saved, history],
  );
}

type AmountCheckProps = Readonly<{ amount: bigint; history: HistoryState }>;

/** Says what someone could guess from the amount of a cash-out. */
export function AmountCheck({ amount, history }: AmountCheckProps) {
  const own = useOwnPayouts(history);
  const found = useMemo(
    () => (history.status === "ready" ? findLookAlikes(amount, history.history, own) : null),
    [amount, history, own],
  );
  if (found?.own) return <OwnMatch {...found} own={found.own} />;
  const newest = history.status === "ready" ? history.newestBlocks : history.status;
  if (newest === "failed" || newest === "missing")
    return (
      <Text>
        We couldn’t compare this amount with the newest payouts. If you just got about as much,
        choose another amount.
      </Text>
    );
  if (!found || newest === "reading")
    return <Text>Comparing this amount with public payouts…</Text>;
  return <Text>{describeWeek(found.others)}</Text>;
}
