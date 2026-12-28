// Draws the chart of the landing page from history.bin, and prints the figures for its text. The page
// is static, so run this and update the text when the numbers get old.
import { readFileSync, writeFileSync } from "node:fs";
import { type HistoryFigures, historyFigures } from "@nosnitch/zcash";

const HISTORY = new URL("../../app/public/history.bin", import.meta.url);
const CHART = new URL("../../landing/public/payouts.svg", import.meta.url);
const HEIGHT = 1000;

const { days: allDays, ...totals } = historyFigures(readFileSync(HISTORY));
const days = allDays.slice(0, -1); // the last day isn't over
const most = Math.max(...days.map(({ payouts }) => payouts));
const busiest = days.find(({ payouts }) => payouts === most);

const bar = ({ payouts }: HistoryFigures["days"][number], i: number) => {
  const height = Math.max(4, Math.round((payouts / most) * HEIGHT));
  return `M${String(i * 10 + 1)} ${String(HEIGHT)}v-${String(height)}h8v${String(height)}z`;
};
const size = `${String(days.length * 10)} ${String(HEIGHT)}`;
writeFileSync(
  CHART,
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size}" preserveAspectRatio="none"><path fill="#12152b" d="${days.map(bar).join("")}"/></svg>\n`,
);

const date = (seconds?: number) => new Date((seconds ?? 0) * 1000).toISOString().slice(0, 10);
console.log({
  ...totals,
  zec: Number(totals.zatoshi / 100_000_000n),
  linkedShare: totals.linkedPayouts / totals.payouts,
  from: date(days[0]?.start),
  to: date(allDays.at(-1)?.start),
  busiestDay: `${date(busiest?.start)}: ${String(most)}`,
});
