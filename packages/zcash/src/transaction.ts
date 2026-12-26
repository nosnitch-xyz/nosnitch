import { ByteReader } from "./byte-reader.ts";

export type Pool = "orchard" | "ironwood";

interface PoolAction {
  pool: Pool;
  data: Uint8Array;
}

export interface ShieldedAction extends PoolAction {
  /** Names the network upgrade whose rules the transaction follows. */
  branch: number;
}

const ACTION_LENGTH = 820;
const VERSION_MASK = 0x7fffffff;
/** The bundle types of version 7 that hold actions. */
const ACTION_BUNDLES = new Map<number, Pool>([
  [3, "orchard"],
  [4, "ironwood"],
]);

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

function readActions(reader: ByteReader, pool: Pool): PoolAction[] {
  const actions: PoolAction[] = [];
  for (let count = reader.compactSize(); count > 0; count--)
    actions.push({ pool, data: reader.take(ACTION_LENGTH) });
  return actions;
}

function readActionsWithProofs(reader: ByteReader, pool: Pool): PoolAction[] {
  const actions = readActions(reader, pool);
  if (actions.length === 0) return actions;
  reader.take(1 + 8 + 32); // flags, value balance, anchor
  reader.take(reader.compactSize()); // proofs
  reader.take(64 * actions.length + 64); // signatures
  return actions;
}

/** Versions 5 (ZIP 225) and 6 (ZIP 229) list every part in a fixed order. */
function readFixedLayout(reader: ByteReader, version: number): PoolAction[] {
  reader.take(8); // lock time, expiry height
  skipTransparent(reader);
  skipSapling(reader);
  const orchard = readActionsWithProofs(reader, "orchard");
  return version === 5 ? orchard : [...orchard, ...readActionsWithProofs(reader, "ironwood")];
}

function readBundle(reader: ByteReader) {
  const type = reader.compactSize();
  const variant = reader.compactSize();
  return { type, variant, data: reader.take(reader.compactSize()) };
}

/** Version 7 (ZIP 248) wraps every part in a typed bundle. */
function readBundles(reader: ByteReader): PoolAction[] {
  reader.take(4); // expiry height
  for (let deltas = reader.compactSize(); deltas > 0; deltas--) {
    reader.compactSize(); // type
    reader.compactSize(); // variant
    reader.take(8); // value
  }
  const actions: PoolAction[] = [];
  for (let effects = reader.compactSize(); effects > 0; effects--) {
    const { type, variant, data } = readBundle(reader);
    const pool = ACTION_BUNDLES.get(type);
    if (!pool) continue;
    if (variant !== 0) throw new Error(`Unsupported bundle variant ${String(variant)}`);
    actions.push(...readActions(new ByteReader(data), pool));
  }
  for (let proofs = reader.compactSize(); proofs > 0; proofs--) readBundle(reader);
  return actions;
}

/** Lists the Orchard and Ironwood actions of a transaction. */
export function shieldedActions(transaction: Uint8Array): ShieldedAction[] {
  const reader = new ByteReader(transaction);
  const version = reader.uint(4) & VERSION_MASK;
  if (version < 5) return []; // older than Orchard
  if (version > 7) throw new Error(`Unsupported transaction version ${String(version)}`);
  reader.take(4); // version group
  const branch = reader.uint(4);
  const actions = version === 7 ? readBundles(reader) : readFixedLayout(reader, version);
  if (!reader.done) throw new Error("Unexpected data after the transaction");
  return actions.map((action) => ({ ...action, branch }));
}
