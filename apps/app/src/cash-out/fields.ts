import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { orchardAddress, parseAddress } from "@nosnitch/zcash";
import { USDT } from "../lib/bnb-chain/index.ts";

const ZEC_DECIMALS = 8;
const ZEC_AMOUNT = /^(\d{1,8})(?:\.(\d{1,8}))?$/;
const BNB_ADDRESS = /^0x[\da-f]{40}$/i;
const ZERO_ADDRESS = `0x${"0".repeat(40)}`;

/** Reads an amount of ZEC that someone typed. Returns null unless it is clear and above zero. */
export function parseZec(text: string): bigint | null {
  // Many phone keyboards offer only a comma. "1,000" can mean two amounts, so it is refused.
  const decimal = text.trim().replace(/(?<=^0),|,(?!\d{3}$)/, ".");
  const [, whole = "", fraction = ""] = ZEC_AMOUNT.exec(decimal) ?? [];
  return BigInt(whole + fraction.padEnd(ZEC_DECIMALS, "0")) || null;
}

/** Writes an amount as ZIP 321 and wallets read it: ZEC with a point, no separators, no unit. */
export function plainZec(zatoshi: bigint): string {
  const digits = zatoshi.toString().padStart(ZEC_DECIMALS + 1, "0");
  const fraction = digits.slice(-ZEC_DECIMALS).replace(/(?<!0)0+$/, "");
  return digits.slice(0, -ZEC_DECIMALS) + (fraction && `.${fraction}`);
}

/** A payment request that Zcash wallets read from a QR code: https://zips.z.cash/zip-0321 */
export function paymentRequest(address: string, zatoshi: bigint): string {
  return `zcash:${address}?amount=${plainZec(zatoshi)}`;
}

/** EIP-55: the hash of the address decides which of its letters are capitals. */
function withChecksum(address: string): string {
  const digits = address.slice(2).toLowerCase();
  const hash = bytesToHex(keccak_256(utf8ToBytes(digits)));
  const cased = Array.from(digits, (digit, i) =>
    Number.parseInt(hash.charAt(i), 16) >= 8 ? digit.toUpperCase() : digit,
  );
  return `0x${cased.join("")}`;
}

/** Says why USDT cannot go to this BNB Chain address, or returns null if it can. */
export function recipientError(address: string): string | null {
  if (!address) return "Enter the BNB Chain address that gets the USDT.";
  if (!BNB_ADDRESS.test(address))
    return "This isn’t a BNB Chain address. It has 0x and then 40 letters and digits.";
  const digits = address.slice(2);
  const isMixed = digits !== digits.toLowerCase() && digits !== digits.toUpperCase();
  if (isMixed && address !== withChecksum(address))
    return "This address has a typo. Copy it again from your wallet.";
  if ([ZERO_ADDRESS, USDT].includes(address.toLowerCase()))
    return "Nobody can use USDT at this address. Enter an address from your own wallet.";
  return null;
}

/** Says why ZEC cannot come back to this address, or returns null if it can. */
export function refundError(text: string): string | null {
  if (!text) return "Enter a ZEC address of your own, in case the swap fails.";
  const address = parseAddress(text);
  if (!address) return "This isn’t a valid Zcash address. Check that you copied all of it.";
  // 1Click refuses Sapling addresses, and does not say how it pays a unified one without Orchard.
  if (address.kind === "shielded" && !address.orchard)
    return "1Click can’t send a refund to this type of address. Use one that starts with u1.";
  return null;
}

/** Keeps only the Orchard part of a refund address, because 1Click publishes all of it. */
export function shortenRefund(text: string): string {
  const address = parseAddress(text);
  return address?.kind === "shielded" && address.orchard ? orchardAddress(address.orchard) : text;
}
