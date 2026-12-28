import { concatBytes } from "@noble/hashes/utils.js";
import type { MinedPayout } from "./bridge.ts";
import { ByteReader } from "./byte-reader.ts";
import { DIVERSIFIER_LENGTH, indexReader, MAX_INDEX, type ViewingKey } from "./viewing-key.ts";

/**
 * Bridge payouts in one compact file, the same for every visitor.
 *
 * Header: first and last height covered (uint32 each).
 * Row: diversifier (11 bytes), amount in zatoshi (uint64), height and time (uint32 each).
 * All numbers are little-endian.
 *
 * The diversifier is the first part of a receiver. It confirms an address you know, and shows the owner
 * of a viewing key which payouts are theirs. It is not enough to work out the address.
 */
export type History = Uint8Array;

export type HistoryPayout = Pick<MinedPayout, "zatoshi" | "height" | "time">;

const HEADER_LENGTH = 8;
const ROW_LENGTH = DIVERSIFIER_LENGTH + 16;
/** So many rows take about 50 milliseconds with a viewing key. */
const ROWS_PER_TURN = 1000;

function diversifierOf(receiverOrRow: Uint8Array): Uint8Array {
  return receiverOrRow.subarray(0, DIVERSIFIER_LENGTH);
}

function encodeHeader(from: number, to: number): Uint8Array {
  const header = new DataView(new ArrayBuffer(HEADER_LENGTH));
  header.setUint32(0, from, true);
  header.setUint32(4, to, true);
  return new Uint8Array(header.buffer);
}

function encodeRow({ receiver, zatoshi, height, time }: MinedPayout): Uint8Array {
  const row = new DataView(new ArrayBuffer(ROW_LENGTH - DIVERSIFIER_LENGTH));
  row.setBigUint64(0, zatoshi, true);
  row.setUint32(8, height, true);
  row.setUint32(12, time, true);
  return concatBytes(diversifierOf(receiver), new Uint8Array(row.buffer));
}

/** Creates a history without payouts that starts at the given height. */
export function emptyHistory(from: number): History {
  return encodeHeader(from, from - 1);
}

/** Returns the first and last height the history covers. */
export function historyRange(history: History): { from: number; to: number } {
  if ((history.length - HEADER_LENGTH) % ROW_LENGTH !== 0)
    throw new Error("The payout history is damaged");
  const reader = new ByteReader(history);
  return { from: reader.uint(4), to: reader.uint(4) };
}

/** Adds the payouts of the blocks that follow the history, up to and including `to`. */
export function extendHistory(history: History, payouts: MinedPayout[], to: number): History {
  const range = historyRange(history);
  if (payouts.some(({ height }) => height <= range.to || height > to))
    throw new RangeError("A payout is outside the new blocks");
  const rows = history.subarray(HEADER_LENGTH);
  return concatBytes(encodeHeader(range.from, to), rows, ...payouts.map(encodeRow));
}

function readRow(row: Uint8Array): HistoryPayout {
  const view = new DataView(row.buffer, row.byteOffset + DIVERSIFIER_LENGTH);
  return {
    zatoshi: view.getBigUint64(0, true),
    height: view.getUint32(8, true),
    time: view.getUint32(12, true),
  };
}

function rowsOf(history: History): Uint8Array[] {
  return Array.from({ length: payoutCount(history) }, (_, i) => {
    const start = HEADER_LENGTH + i * ROW_LENGTH;
    return history.subarray(start, start + ROW_LENGTH);
  });
}

/** Lists the payouts to one Orchard receiver, oldest first. */
export function findPayouts(history: History, receiver: Uint8Array): HistoryPayout[] {
  const diversifier = diversifierOf(receiver);
  return rowsOf(history)
    .filter((row) => diversifier.every((byte, i) => byte === row[i]))
    .map(readRow);
}

export interface WalletPayout extends HistoryPayout {
  /** The number of the address in its wallet. */
  index: bigint;
}

/**
 * Lists the payouts to all addresses of a wallet, oldest first. It takes a second or two, and lets the
 * page respond meanwhile.
 */
export async function findWalletPayouts(
  history: History,
  key: ViewingKey,
): Promise<WalletPayout[]> {
  const indexOf = indexReader(key);
  const found: WalletPayout[] = [];
  for (const [i, row] of rowsOf(history).entries()) {
    if (i % ROWS_PER_TURN === 0) await new Promise((resolve) => setTimeout(resolve));
    const index = indexOf(diversifierOf(row));
    if (index < MAX_INDEX) found.push({ ...readRow(row), index });
  }
  return found;
}

/** Returns how many payouts the history holds. */
export function payoutCount(history: History): number {
  return (history.length - HEADER_LENGTH) / ROW_LENGTH;
}

/** Lists the newest payouts, newest first. */
export function latestPayouts(history: History, limit: number): HistoryPayout[] {
  const length = Math.min(limit, payoutCount(history));
  return Array.from({ length }, (_, i) => {
    const end = history.length - i * ROW_LENGTH;
    return readRow(history.subarray(end - ROW_LENGTH, end));
  });
}

const SECONDS_PER_DAY = 86_400;

export interface HistoryFigures {
  payouts: number;
  zatoshi: bigint;
  receivers: number;
  /** Payouts to a receiver that got more than one, so anyone can add them up. */
  linkedPayouts: number;
  /** Payouts to the receiver that got the most. */
  mostToOne: number;
  /** One entry for every day in UTC since the first payout, also for days without any. */
  days: { start: number; payouts: number; zatoshi: bigint }[];
}

/** Adds up all payouts. */
export function historyFigures(history: History): HistoryFigures {
  const perReceiver = new Map<bigint, number>();
  const days: HistoryFigures["days"] = [];
  let zatoshi = 0n;
  for (const row of rowsOf(history)) {
    const key = new DataView(row.buffer, row.byteOffset).getBigUint64(0);
    const payout = readRow(row);
    perReceiver.set(key, (perReceiver.get(key) ?? 0) + 1);
    zatoshi += payout.zatoshi;

    const start = payout.time - (payout.time % SECONDS_PER_DAY);
    const index = days[0] ? Math.max(0, (start - days[0].start) / SECONDS_PER_DAY) : 0;
    while (days.length <= index)
      days.push({
        start: (days.at(-1)?.start ?? start - SECONDS_PER_DAY) + SECONDS_PER_DAY,
        payouts: 0,
        zatoshi: 0n,
      });
    const day = days[index];
    if (!day) continue; // cannot happen: the loop above added it
    day.payouts += 1;
    day.zatoshi += payout.zatoshi;
  }
  const counts = [...perReceiver.values()];
  return {
    payouts: payoutCount(history),
    zatoshi,
    receivers: perReceiver.size,
    linkedPayouts: counts.reduce((sum, count) => (count > 1 ? sum + count : sum), 0),
    mostToOne: counts.reduce((most, count) => Math.max(most, count), 0),
    days,
  };
}
