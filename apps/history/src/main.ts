import { existsSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import {
  bridgePayouts,
  chainHeight,
  emptyHistory,
  extendHistory,
  FIRST_PAYOUT_HEIGHT,
  historyRange,
} from "@nosnitch/zcash";

// Newer blocks can still be replaced. The app reads those itself.
const CONFIRMATIONS = 100;

const file = process.argv[2];
if (!file) throw new Error("Usage: pnpm --filter @nosnitch/history start <file>");

const history = existsSync(file)
  ? new Uint8Array(await readFile(file))
  : emptyHistory(FIRST_PAYOUT_HEIGHT);
const from = historyRange(history).to + 1;
const to = (await chainHeight()) - CONFIRMATIONS;

if (to < from) {
  console.log("The history is up to date.");
} else {
  const payouts = await bridgePayouts(from, to);
  // Renaming is atomic, so visitors never get a half-written file.
  await writeFile(`${file}.tmp`, extendHistory(history, payouts, to));
  await rename(`${file}.tmp`, file);
  console.log(
    `Added ${String(payouts.length)} payouts from blocks ${String(from)} to ${String(to)}.`,
  );
}
