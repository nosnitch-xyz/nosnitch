const DECIMALS = 18;
const DECIMAL_NUMBER = /^(\d+)(?:\.(\d{1,18}))?$/;

/** Reads a plain decimal number such as "12.5" exactly. Returns null for anything else. */
export function parseUsdt(text: string): bigint | null {
  const [, whole, fraction = ""] = DECIMAL_NUMBER.exec(text) ?? [];
  return whole === undefined ? null : BigInt(whole + fraction.padEnd(DECIMALS, "0"));
}

/** Writes an amount so that `parseUsdt` reads the same amount back: no separators and no unit. */
export function formatUsdt(amount: bigint): string {
  if (amount < 0n) throw new RangeError("A USDT amount cannot be negative");
  const digits = amount.toString().padStart(DECIMALS + 1, "0");
  const fraction = digits.slice(-DECIMALS).replace(/(?<!0)0+$/, "");
  return digits.slice(0, -DECIMALS) + (fraction && `.${fraction}`);
}
