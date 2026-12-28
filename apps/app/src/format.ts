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

const day = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });

/** Formats the start of a day in UTC. */
export function formatDay(seconds: number): string {
  return day.format(seconds * 1000);
}

export function formatMonth(seconds: number): string {
  return month.format(seconds * 1000);
}
