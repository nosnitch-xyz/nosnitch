import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import {
  bridgePayouts,
  chainHeight,
  emptyHistory,
  extendHistory,
  FIRST_PAYOUT_HEIGHT,
  historyRange,
} from "@nosnitch/zcash";

const FOLDER = new URL("../../app/public/", import.meta.url);
const FILE = new URL("payouts.bin", FOLDER);
const UNFINISHED_FILE = new URL("payouts.unfinished.bin", FOLDER);
// Newer blocks can still be replaced. The app reads those itself.
const CONFIRMATIONS = 100;

const history = existsSync(FILE)
  ? new Uint8Array(await readFile(FILE))
  : emptyHistory(FIRST_PAYOUT_HEIGHT);
const from = historyRange(history).to + 1;
const to = (await chainHeight()) - CONFIRMATIONS;

if (to < from) {
  console.log("The history is up to date.");
} else {
  const payouts = await bridgePayouts(from, to);
  // Renaming is atomic, so visitors never get a half-written file.
  await mkdir(FOLDER, { recursive: true });
  await writeFile(UNFINISHED_FILE, extendHistory(history, payouts, to));
  await rename(UNFINISHED_FILE, FILE);
  console.log(
    `Added ${String(payouts.length)} payouts from blocks ${String(from)} to ${String(to)}.`,
  );
}
