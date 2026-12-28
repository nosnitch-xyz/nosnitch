import { type History, type HistoryFigures, historyFigures } from "@nosnitch/zcash";
import { Heading, Text } from "@once-ui-system/core";
import { type PointerEvent, useMemo, useState } from "react";
import { formatCount, formatDay, formatMonth, formatZec } from "../format.ts";
import styles from "./chart.module.css";

const HEIGHT = 1000;
const ZATOSHI_PER_ZEC = 100_000_000n;

type Day = HistoryFigures["days"][number];

function drawBar({ payouts }: Day, index: number, most: number): string {
  const height = String(Math.max(4, Math.round((payouts / most) * HEIGHT)));
  return `M${String(index * 10 + 1)} ${String(HEIGHT)}v-${height}h8v${height}z`;
}

function Bars({ days }: Readonly<{ days: Day[] }>) {
  const most = Math.max(...days.map(({ payouts }) => payouts));
  const [pointed, setPointed] = useState<number | null>(null);
  const busiest = days.findIndex(({ payouts }) => payouts === most);
  const shown = days[pointed ?? busiest];
  const width = days.length * 10;

  const point = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - box.left) / box.width) * days.length);
    setPointed(Math.min(days.length - 1, Math.max(0, index)));
  };

  if (!shown) return null;
  return (
    <figure className={styles.figure}>
      <figcaption>
        {pointed === null ? "Busiest day: " : ""}
        <strong>{formatDay(shown.start)}</strong>, {formatCount(shown.payouts)} payouts,{" "}
        {formatZec((shown.zatoshi / ZATOSHI_PER_ZEC) * ZATOSHI_PER_ZEC)}
      </figcaption>
      <svg
        role="img"
        aria-label={`Payouts per day since ${formatDay(days[0]?.start ?? 0)}`}
        viewBox={`0 0 ${String(width)} ${String(HEIGHT)}`}
        preserveAspectRatio="none"
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => {
          setPointed(null);
        }}
      >
        <path className={styles.bars} d={days.map((day, i) => drawBar(day, i, most)).join("")} />
        <path className={styles.shown} d={drawBar(shown, pointed ?? busiest, most)} />
      </svg>
      <div className={styles.months} aria-hidden="true">
        {days.map(({ start }, i) =>
          i === 0 || new Date(start * 1000).getUTCDate() === 1 ? (
            <span key={start} style={{ left: `${String((i / days.length) * 100)}%` }}>
              {formatMonth(start)}
            </span>
          ) : null,
        )}
      </div>
    </figure>
  );
}

/** What all payouts together show. It names nobody. */
export function PayoutChart({ history }: Readonly<{ history: History }>) {
  const figures = useMemo(() => historyFigures(history), [history]);
  const facts = [
    [figures.payouts, "payouts that anyone can read"],
    [Number(figures.zatoshi / ZATOSHI_PER_ZEC), "ZEC paid out in the open"],
    [
      figures.linkedPayouts,
      "payouts to an address that was paid more than once, so anyone can add them up",
    ],
    [figures.mostToOne, "payouts to one single address"],
  ] as const;
  return (
    <section className={styles.chart} aria-labelledby="chart-title">
      <Heading as="h2" id="chart-title" textVariant="display-strong-s">
        Every day adds more.
      </Heading>
      <Bars days={figures.days} />
      <dl className={styles.facts}>
        {facts.map(([count, label]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{formatCount(count)}</dd>
          </div>
        ))}
      </dl>
      <Text textVariant="body-default-s" onBackground="neutral-weak">
        Payouts by the NEAR Intents bridge since 1 September 2026. Days are in UTC.
      </Text>
    </section>
  );
}
