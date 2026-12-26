const ZEC_DECIMALS = 8;

const integer = new Intl.NumberFormat("en");
const zec = new Intl.NumberFormat("en", { maximumFractionDigits: ZEC_DECIMALS });
const minute = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

/** Formats an amount exactly, without going through a floating-point number. */
export function formatZec(zatoshi: bigint): string {
  const digits = zatoshi.toString().padStart(ZEC_DECIMALS + 1, "0");
  const decimal = `${digits.slice(0, -ZEC_DECIMALS)}.${digits.slice(-ZEC_DECIMALS)}`;
  return `${zec.format(decimal as Intl.StringNumericLiteral)} ZEC`;
}

export function formatCount(count: number): string {
  return integer.format(count);
}

export function formatTime(seconds: number): string {
  return minute.format(seconds * 1000);
}
