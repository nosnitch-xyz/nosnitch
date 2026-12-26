import { ByteReader } from "./byte-reader.ts";

const ACTION_LENGTH = 820;
const VERSION_MASK = 0x7fffffff;

function skipTransparent(reader: ByteReader): void {
  for (let inputs = reader.compactSize(); inputs > 0; inputs--) {
    reader.take(36);
    reader.take(reader.compactSize());
    reader.take(4);
  }
  for (let outputs = reader.compactSize(); outputs > 0; outputs--) {
    reader.take(8);
    reader.take(reader.compactSize());
  }
}

function skipSapling(reader: ByteReader): void {
  const spends = reader.compactSize();
  reader.take(96 * spends);
  const outputs = reader.compactSize();
  reader.take(756 * outputs);
  if (spends + outputs === 0) return;
  const anchor = spends > 0 ? 32 : 0;
  reader.take(8 + anchor + (192 + 64) * spends + 192 * outputs + 64);
}

function readActions(reader: ByteReader): Uint8Array[] {
  const actions: Uint8Array[] = [];
  const count = reader.compactSize();
  for (let i = 0; i < count; i++) actions.push(reader.take(ACTION_LENGTH));
  if (count === 0) return actions;
  reader.take(1 + 8 + 32); // flags, value balance, anchor
  reader.take(reader.compactSize()); // proofs
  reader.take(64 * count + 64); // signatures
  return actions;
}

/**
 * Lists the Orchard and Ironwood actions of a transaction in version 5 (ZIP 225) or 6 (ZIP 229).
 * Versions 1 to 4 are older than Orchard, so they have none.
 */
export function shieldedActions(transaction: Uint8Array): Uint8Array[] {
  const reader = new ByteReader(transaction);
  const version = reader.uint(4) & VERSION_MASK;
  if (version < 5) return [];
  if (version > 6) throw new Error(`Unsupported transaction version ${String(version)}`);
  reader.take(16); // version group, consensus branch, lock time, expiry height
  skipTransparent(reader);
  skipSapling(reader);
  const actions = readActions(reader);
  if (version === 6) actions.push(...readActions(reader));
  if (!reader.done) throw new Error("Unexpected data after the transaction");
  return actions;
}
