import { blake2b } from "@noble/hashes/blake2.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import type { MinedPayout } from "./bridge.ts";
import { ByteReader } from "./byte-reader.ts";

/**
 * Bridge payouts in one compact file, the same for every visitor.
 *
 * Header: first and last height covered (uint32 each).
 * Row: receiver key (8 bytes), amount in zatoshi (uint64), height and time (uint32 each).
 * All numbers are little-endian.
 */
export type History = Uint8Array;

export type HistoryPayout = Pick<MinedPayout, "zatoshi" | "height" | "time">;

const HEADER_LENGTH = 8;
const KEY_LENGTH = 8;
const ROW_LENGTH = 24;

/** A short hash, so the file can confirm an address you know but not reveal one you don't. */
function receiverKey(receiver: Uint8Array): Uint8Array {
  const personalization = utf8ToBytes("NoSnitch_History");
  return blake2b(receiver, { dkLen: KEY_LENGTH, personalization });
}

function encodeHeader(from: number, to: number): Uint8Array {
  const header = new DataView(new ArrayBuffer(HEADER_LENGTH));
  header.setUint32(0, from, true);
  header.setUint32(4, to, true);
  return new Uint8Array(header.buffer);
}

function encodeRow({ receiver, zatoshi, height, time }: MinedPayout): Uint8Array {
  const row = new DataView(new ArrayBuffer(ROW_LENGTH - KEY_LENGTH));
  row.setBigUint64(0, zatoshi, true);
  row.setUint32(8, height, true);
  row.setUint32(12, time, true);
  return concatBytes(receiverKey(receiver), new Uint8Array(row.buffer));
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

/** Lists the payouts to one Orchard receiver, oldest first. */
export function findPayouts(history: History, receiver: Uint8Array): HistoryPayout[] {
  const wanted = bytesToHex(receiverKey(receiver));
  const found: HistoryPayout[] = [];
  for (let offset = HEADER_LENGTH; offset < history.length; offset += ROW_LENGTH) {
    const row = history.subarray(offset, offset + ROW_LENGTH);
    if (bytesToHex(row.subarray(0, KEY_LENGTH)) !== wanted) continue;
    const view = new DataView(row.buffer, row.byteOffset + KEY_LENGTH);
    found.push({
      zatoshi: view.getBigUint64(0, true),
      height: view.getUint32(8, true),
      time: view.getUint32(12, true),
    });
  }
  return found;
}
