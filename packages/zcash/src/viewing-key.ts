import { BinaryFF1 } from "@noble/ciphers/ff1.js";
import { bytesToNumberLE, equalBytes, numberToBytesLE } from "@noble/curves/utils.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { concatBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { decodePoint, encodePoint, groupHash, Pallas } from "./pallas.ts";
import { sinsemillaCommitment } from "./sinsemilla.ts";
import { decodeUnified } from "./unified.ts";

/**
 * The Orchard part of a viewing key that finds incoming payments. It can't spend. Whoever has it can
 * see every payment that the wallet ever gets, so treat it as a secret.
 */
export interface ViewingKey {
  /** Turns the number of an address into its diversifier, and back. */
  diversifierKey: Uint8Array;
  /** Connects all addresses of the wallet. */
  incomingKey: bigint;
}

const ORCHARD = 3;
const FULL = { prefix: "uview", lengths: [65, 65, 128, 96] };
const INCOMING = { prefix: "uivk", lengths: [65, 65, 64, 64] };
export const DIVERSIFIER_LENGTH = 11;
/**
 * The numbers of real addresses are below this. Wallets count up from zero, or add the time in seconds to
 * 2³². For a stranger's address the number is random, so the chance of being below is 1 in 2⁴⁰.
 */
export const MAX_INDEX = 1n << 48n;

const { Fn, Fp } = Pallas;
/** Two field elements of 255 bits. */
const incomingKeyCommitment = sinsemillaCommitment("z.cash:Orchard-CommitIvk", 510n);

function isInRange(value: bigint, order: bigint): boolean {
  return value > 0n && value < order;
}

/** Derives the external incoming key from a full one (4.2.3 of the specification). */
function fromFullKey(key: Uint8Array): ViewingKey {
  const spendValidatingKey = key.subarray(0, 32);
  const nullifierKey = key.subarray(32, 64);
  const randomness = key.subarray(64);
  decodePoint(spendValidatingKey); // throws if it is not a point
  const ak = bytesToNumberLE(spendValidatingKey);
  const nk = bytesToNumberLE(nullifierKey);
  const rivk = bytesToNumberLE(randomness);
  if (ak >= Fp.ORDER || nk >= Fp.ORDER || rivk >= Fn.ORDER) throw new Error("Invalid viewing key");
  const expanded = blake2b(
    concatBytes(randomness, Uint8Array.of(0x82), spendValidatingKey, nullifierKey),
    { personalization: utf8ToBytes("Zcash_ExpandSeed") },
  );
  return {
    diversifierKey: expanded.slice(0, 32),
    incomingKey: incomingKeyCommitment(ak | (nk << 255n), rivk),
  };
}

function decodeKey(text: string): ViewingKey | null {
  const isFull = text.startsWith(`${FULL.prefix}1`);
  const { prefix, lengths } = isFull ? FULL : INCOMING;
  const orchard = decodeUnified(prefix, lengths, text).get(ORCHARD);
  if (!orchard) return null;
  const key = isFull
    ? fromFullKey(orchard)
    : {
        diversifierKey: orchard.slice(0, 32),
        incomingKey: bytesToNumberLE(orchard.subarray(32)),
      };
  return isInRange(key.incomingKey, Fp.ORDER) ? key : null;
}

/**
 * Reads a unified viewing key for mainnet, "uview1…" or "uivk1…". Returns null for anything else, and
 * for a key without an Orchard part.
 */
export function parseViewingKey(text: string): ViewingKey | null {
  try {
    return decodeKey(text.trim());
  } catch {
    // The decoders throw on a bad character, checksum or length.
    return null;
  }
}

/** Makes the Orchard receiver with this number, which can be up to 88 bits long. */
export function receiverAt({ diversifierKey, incomingKey }: ViewingKey, index: bigint): Uint8Array {
  const diversifier = BinaryFF1(diversifierKey).encrypt(numberToBytesLE(index, DIVERSIFIER_LENGTH));
  const base = groupHash("z.cash:Orchard-gd", diversifier);
  return concatBytes(diversifier, encodePoint(base.multiplyUnsafe(incomingKey)));
}

/** Makes an address that was never used. Its number is far above those that wallets give out. */
export function newReceiver(key: ViewingKey): Uint8Array {
  return receiverAt(key, bytesToNumberLE(randomBytes(6)) | (MAX_INDEX >> 1n));
}

/** Tells the number of an address from its diversifier. Any other wallet's gives a random one. */
export function indexReader({ diversifierKey }: ViewingKey): (diversifier: Uint8Array) => bigint {
  const cipher = BinaryFF1(diversifierKey);
  return (diversifier) => bytesToNumberLE(cipher.decrypt(diversifier));
}

/** Says whether payments to this Orchard receiver arrive in the wallet of the key. */
export function ownsReceiver(key: ViewingKey, receiver: Uint8Array): boolean {
  const index = indexReader(key)(receiver.subarray(0, DIVERSIFIER_LENGTH));
  return equalBytes(receiverAt(key, index), receiver);
}
