import { ownsReceiver, parseAddress, parseViewingKey, type ViewingKey } from "@nosnitch/zcash";
import { type Provider, WalletError } from "./bnb-chain/index.ts";

/**
 * NoirWallet, a Zcash wallet as a browser extension. These are the calls that its official adapter
 * makes too: https://github.com/NoirWallet/zcash-wallet-adapter
 */
export const NOIR_WALLET_URL =
  "https://chromewebstore.google.com/detail/noir-wallet/mfoghjbpfanobmnoemoepenjjcmfpmdn";

const TRANSACTION_ID = /^[\da-f]{64}$/i;

function findProvider(): Provider | null {
  const { noirwallet } = window as { noirwallet?: { zcash?: Partial<Provider> } | null };
  const provider = noirwallet?.zcash;
  return typeof provider?.request === "function" ? (provider as Provider) : null;
}

/** For `useSyncExternalStore(subscribeToNoirWallet, hasNoirWallet)`. */
export function subscribeToNoirWallet(onChange: () => void): () => void {
  window.addEventListener("noirwallet#initialized", onChange);
  return () => {
    window.removeEventListener("noirwallet#initialized", onChange);
  };
}

export function hasNoirWallet(): boolean {
  return findProvider() !== null;
}

// The adapter's documentation names the codes 4001 and 5000 for a decline. NoirWallet 2.3.1 sends
// -32603 for every problem with Zcash, so there only the text tells a decline from the others.
function isDecline(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return (
    code === 4001 ||
    code === 5000 ||
    /^User (?:rejected|cancelled the unlock)/.test(String(message))
  );
}

async function ask(method: string, params?: unknown[]): Promise<unknown> {
  try {
    return await findProvider()?.request(params ? { method, params } : { method });
  } catch (cause) {
    throw new WalletError(isDecline(cause) ? "refused" : "failed", { cause });
  }
}

/** Connects if needed. Returns the shielded address as the wallet wrote it: check it like typed text. */
export async function connectNoirWallet(): Promise<string> {
  // The first call never opens a window. It answers null if the wallet is locked or not connected.
  const account = (await ask("zcash_getAccounts")) ?? (await ask("zcash_requestAccounts"));
  const { shielded } = (account ?? {}) as { shielded?: unknown };
  if (typeof shielded !== "string") throw new WalletError("failed");
  return shielded;
}

/**
 * Asks for the viewing key of the account. The wallet warns twice, because the key shows all payments, so
 * keep it in memory only. Throws if the key doesn't belong to the wallet's own address: money sent to an
 * address made with it would be lost.
 */
export async function requestViewingKey(): Promise<ViewingKey> {
  const address = parseAddress(await connectNoirWallet());
  const text = await ask("zcash_exportViewingKey");
  const key = typeof text === "string" ? parseViewingKey(text) : null;
  const orchard = address?.kind === "shielded" ? address.orchard : null;
  if (!key || !orchard || !ownsReceiver(key, orchard)) throw new WalletError("failed");
  return key;
}

/**
 * Opens the wallet to send from its shielded balance. `amount` is ZEC as a decimal number. After the
 * problem "unconfirmed" the ZEC may be on its way: the wallet stops answering after 5 minutes, but
 * the user can still confirm in its window.
 */
export async function sendWithNoirWallet(to: string, amount: string): Promise<void> {
  const payment = { to, amount, fundingSource: "shielded" };
  const id = await ask("zcash_sendTransaction", [payment]).catch((error: unknown) => {
    const wasDeclined = error instanceof WalletError && error.problem === "refused";
    throw wasDeclined ? error : new WalletError("unconfirmed", { cause: error });
  });
  if (typeof id !== "string" || !TRANSACTION_ID.test(id)) throw new WalletError("unconfirmed");
}
