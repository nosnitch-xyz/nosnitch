const VERSION = "1";
const MAX_DATA_LENGTH = 4000;
const CHECKSUM_LENGTH = 4;

/** CRC-32. It finds damage, not fraud: anyone can make a valid link. */
function checksum(bytes: Uint8Array): Uint8Array {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const result = new Uint8Array(CHECKSUM_LENGTH);
  new DataView(result.buffer).setUint32(0, ~crc);
  return result;
}

// Base 36 has only letters and digits. Chat apps treat characters like "_", "-", and "." in a link
// as formatting, turn them into others, or leave them out at the end.
function toBase36(bytes: Uint8Array): string {
  return bytes.reduce((number, byte) => number * 256n + BigInt(byte), 0n).toString(36);
}

function fromBase36(text: string): Uint8Array {
  let number = 0n;
  for (const digit of text) number = number * 36n + BigInt(Number.parseInt(digit, 36));
  const bytes: number[] = [];
  for (; number > 0n; number /= 256n) bytes.push(Number(number % 256n));
  return Uint8Array.from(bytes.toReversed());
}

/** Writes texts without line breaks as the part of a link after "#". The first one is not empty. */
export function writeFields(fields: string[]): string {
  const text = new TextEncoder().encode(fields.join("\n"));
  return VERSION + toBase36(Uint8Array.of(...text, ...checksum(text)));
}

/** Reads the part of a link after "#". Returns no fields if the link is damaged. */
export function readFields(fragment: string): string[] {
  // Stops at the first other character, because clients add punctuation or tracking to a link.
  const [data = ""] = /^[\da-z]+/i.exec(fragment.replace(/^#/, "")) ?? [];
  if (!data.startsWith(VERSION) || data.length > MAX_DATA_LENGTH) return [];

  const bytes = fromBase36(data.slice(VERSION.length));
  const text = bytes.subarray(0, -CHECKSUM_LENGTH);
  const isIntact = checksum(text).every((byte, i) => byte === bytes[text.length + i]);
  try {
    return isIntact ? new TextDecoder("utf-8", { fatal: true }).decode(text).split("\n") : [];
  } catch {
    // The decoder throws on bytes that are not UTF-8.
    return [];
  }
}
