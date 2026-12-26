import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { base58 } from "@scure/base";

/** The key 1Click signs quotes with, from its SDK. Only tests pass another one. */
export const ONE_CLICK_KEY = "reYaWhvwu8Jzo3WUM3zhn6VrhuMEF4eADL17qtRVifc";

/** Checks 1Click's signature: ed25519 over base58(sha256(JSON with sorted keys)). */
export function isSigned(
  fields: Record<string, unknown>,
  signature: string,
  publicKey: string,
): boolean {
  const keys = Object.keys(fields).sort((a, b) => (a < b ? -1 : 1)); // not by locale
  const json = JSON.stringify(fields, keys);
  const message = utf8ToBytes(base58.encode(sha256(utf8ToBytes(json))));
  try {
    return ed25519.verify(base58.decode(signature), message, base58.decode(publicKey));
  } catch {
    return false; // not base58, or not 64 bytes
  }
}
