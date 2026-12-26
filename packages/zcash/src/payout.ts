import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { bytesToNumberLE, equalBytes } from "@noble/curves/utils.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { deriveNote } from "./note.ts";
import { decodePoint, encodePoint } from "./pallas.ts";
import { type ShieldedAction, shieldedActions } from "./transaction.ts";

/** `receiver` is the 43-byte Orchard receiver, the same bytes `parseAddress` returns. */
export interface Payout {
  receiver: Uint8Array;
  zatoshi: bigint;
}

// The bridge encrypts its outputs with an all-zero outgoing viewing key, so anyone can open them.
const PUBLIC_OUTGOING_KEY = new Uint8Array(32);
const NONCE = new Uint8Array(12);

/** The first byte of a note. Wallets ignore notes that use the wrong one for their pool. */
const NOTE_FORMATS = { orchard: 2, ironwood: 3 };
/** The network upgrades with exactly these formats: NU6.3, NU7 and NU8 (ZIPs 258, 259 and 280). */
const KNOWN_BRANCHES = new Set([0x37a5165b, 0x77190ad9, 0x42e13092]);

function deriveKey(personalization: string, ...parts: Uint8Array[]): Uint8Array {
  return blake2b(concatBytes(...parts), {
    dkLen: 32,
    personalization: utf8ToBytes(personalization),
  });
}

function decrypt(action: Uint8Array, outgoingKey: Uint8Array) {
  const valueCommitment = action.subarray(0, 32);
  const noteCommitment = action.subarray(96, 128);
  const ephemeralKey = action.subarray(128, 160);
  try {
    const outKey = deriveKey(
      "Zcash_Orchardock",
      outgoingKey,
      valueCommitment,
      noteCommitment,
      ephemeralKey,
    );
    const opened = chacha20poly1305(outKey, NONCE).decrypt(action.subarray(740, 820));
    const transmissionKey = opened.subarray(0, 32);
    const ephemeralSecret = bytesToNumberLE(opened.subarray(32));
    const sharedSecret = encodePoint(decodePoint(transmissionKey).multiplyUnsafe(ephemeralSecret));

    const noteKey = deriveKey("Zcash_OrchardKDF", sharedSecret, ephemeralKey);
    const note = chacha20poly1305(noteKey, NONCE).decrypt(action.subarray(160, 740));
    return { note, transmissionKey, ephemeralSecret };
  } catch {
    // Another key was used, or the sender put in a point or number that is not valid.
    return null;
  }
}

/**
 * Opens one action with an outgoing viewing key (section 4.20.3 of the protocol specification).
 *
 * Returns null if the key does not fit, or if the note is not the one the network accepted. Nodes
 * never check the encrypted part, so a sender can write any receiver and amount there.
 */
export function openAction(
  { data, pool, branch }: ShieldedAction,
  outgoingKey: Uint8Array,
): Payout | null {
  const opened = decrypt(data, outgoingKey);
  if (!opened) return null;
  const { note, transmissionKey, ephemeralSecret } = opened;

  if (note[0] !== NOTE_FORMATS[pool]) {
    // Anyone can write a wrong byte, so it must not stop the reader. Only a network upgrade can make
    // a new format valid, and nobody can fake that: nodes reject a transaction of another branch.
    if (KNOWN_BRANCHES.has(branch)) return null;
    throw new Error(`Unknown note format in consensus branch ${branch.toString(16)}`);
  }

  const receiver = concatBytes(note.subarray(1, 12), transmissionKey);
  const zatoshi = bytesToNumberLE(note.subarray(12, 20));
  const seed = note.subarray(20, 52);
  const genuine = deriveNote({ pool, receiver, zatoshi, nullifier: data.subarray(32, 64), seed });
  const isGenuine =
    genuine.ephemeralSecret === ephemeralSecret &&
    equalBytes(genuine.commitment, data.subarray(96, 128)) &&
    equalBytes(genuine.ephemeralKey, data.subarray(128, 160));
  return isGenuine ? { receiver, zatoshi } : null;
}

/** Reads every shielded output of a transaction that is open to the public. */
export function readPayouts(transaction: Uint8Array): Payout[] {
  return shieldedActions(transaction)
    .map((action) => openAction(action, PUBLIC_OUTGOING_KEY))
    .filter((payout) => payout !== null);
}
