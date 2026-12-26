import { isRecord } from "./abi.ts";
import type { Provider } from "./provider.ts";

/** A wallet in this browser. It chooses its own name and icon, so neither proves what it is. */
export interface Wallet {
  id: string;
  name: string;
  /** A data: URI. Show it only in an <img>, where an SVG cannot run scripts. */
  icon: string | null;
  provider: Provider;
}

const UNANNOUNCED_ID = "window.ethereum";

const subscribers = new Set<() => void>();
let wallets: readonly Wallet[] = [];
let isListening = false;

function isProvider(value: unknown): value is Provider {
  return isRecord(value) && typeof value.request === "function";
}

function toWallet(detail: unknown): Wallet | null {
  if (!isRecord(detail) || !isRecord(detail.info) || !isProvider(detail.provider)) return null;
  const { uuid, name, icon } = detail.info;
  if (typeof uuid !== "string" || typeof name !== "string") return null;
  const isDataImage = typeof icon === "string" && icon.startsWith("data:image/");
  return { id: uuid, name, icon: isDataImage ? icon : null, provider: detail.provider };
}

function addWallet(event: Event): void {
  const wallet = toWallet((event as CustomEvent<unknown>).detail);
  if (!wallet || wallets.some(({ id }) => id === wallet.id)) return;
  wallets = [...wallets.filter(({ id }) => id !== UNANNOUNCED_ID), wallet];
  for (const notify of subscribers) notify();
}

function findWallets(): void {
  isListening = true;
  // EIP-6963: the listener stays for the lifetime of the page.
  window.addEventListener("eip6963:announceProvider", addWallet);
  window.dispatchEvent(new Event("eip6963:requestProvider"));

  const provider = "ethereum" in window ? window.ethereum : null;
  if (wallets.length > 0 || !isProvider(provider)) return;
  wallets = [{ id: UNANNOUNCED_ID, name: "Browser wallet", icon: null, provider }];
  for (const notify of subscribers) notify();
}

/** For `useSyncExternalStore(subscribeToWallets, getWallets)`. */
export function subscribeToWallets(onChange: () => void): () => void {
  subscribers.add(onChange);
  if (!isListening) findWallets();
  return () => {
    subscribers.delete(onChange);
  };
}

export function getWallets(): readonly Wallet[] {
  return wallets;
}
