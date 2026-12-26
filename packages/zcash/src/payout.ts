import { chacha20poly1305 } from "@noble/ciphers/chacha.js";
import { blake2b } from "@noble/hashes/blake2.js";
import { concatBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { multiply } from "./pallas.ts";
import { shieldedActions } from "./transaction.ts";

/** `receiver` is the 43-byte Orchard receiver, the same bytes `parseAddress` returns. */
export interface Payout {
  receiver: Uint8Array;
  zatoshi: bigint;
}

// The bridge encrypts its outputs with an all-zero outgoing viewing key, so anyone can open them.
const PUBLIC_OUTGOING_KEY = new Uint8Array(32);
const NONCE = new Uint8Array(12);

function deriveKey(personalization: string, ...parts: Uint8Array[]): Uint8Array {
  return blake2b(concatBytes(...parts), {
    dkLen: 32,
    personalization: utf8ToBytes(personalization),
  });
}

/** Opens one action with an outgoing viewing key. Returns null if the key does not fit. */
export function openAction(action: Uint8Array, outgoingKey: Uint8Array): Payout | null {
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
    const sharedSecret = multiply(opened.subarray(32), transmissionKey);

    const noteKey = deriveKey("Zcash_OrchardKDF", sharedSecret, ephemeralKey);
    const note = chacha20poly1305(noteKey, NONCE).decrypt(action.subarray(160, 740));
    return {
      receiver: concatBytes(note.subarray(1, 12), transmissionKey),
      zatoshi: new DataView(note.buffer, note.byteOffset).getBigUint64(12, true),
    };
  } catch {
    // Decryption throws when the action was encrypted with another key.
    return null;
  }
}

/** Reads every shielded output of a transaction that is open to the public. */
export function readPayouts(transaction: Uint8Array): Payout[] {
  return shieldedActions(transaction)
    .map((action) => openAction(action, PUBLIC_OUTGOING_KEY))
    .filter((payout) => payout !== null);
}
