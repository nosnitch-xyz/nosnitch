const ADDRESS = /^0x[0-9a-f]{40}$/i;
const BYTES32 = /^0x[0-9a-f]{64}$/i;
const QUANTITY = /^0x[0-9a-f]{1,64}$/i;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isAddress(value: unknown): value is string {
  return typeof value === "string" && ADDRESS.test(value);
}

/** A block hash or a transaction hash. */
export function isHash(value: unknown): value is string {
  return typeof value === "string" && BYTES32.test(value);
}

/** Compares hex text, which some servers write with capital letters. `expected` is lower case. */
export function isSameHex(value: unknown, expected: string): boolean {
  return typeof value === "string" && value.toLowerCase() === expected;
}

/** Reads a number the way JSON-RPC writes it, such as "0x38". */
export function parseQuantity(value: unknown): bigint {
  if (typeof value !== "string" || !QUANTITY.test(value)) throw new Error("Not a JSON-RPC number");
  return BigInt(value);
}

/** Reads one 32-byte value. An empty or longer answer is an error, not a zero. */
export function parseWord(value: unknown): bigint {
  if (!isHash(value)) throw new Error("Not a 32-byte value");
  return BigInt(value);
}

export function addressWord(address: string): string {
  if (!isAddress(address)) throw new Error("Not a BNB Chain address");
  return address.slice(2).toLowerCase().padStart(64, "0");
}

export function uintWord(value: bigint): string {
  if (value < 0n || value >= 1n << 256n) throw new RangeError("Does not fit in 32 bytes");
  return value.toString(16).padStart(64, "0");
}
