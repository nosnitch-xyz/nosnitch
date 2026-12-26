import { findPayouts, type History, type HistoryPayout, historyRange } from "@nosnitch/zcash";
import {
  connectWallet,
  isSanctioned,
  type Provider,
  readTransfer,
  sendUsdt,
  usdtBalance,
  walletRead,
  watchTransfer,
  watchWallet,
} from "../lib/bnb-chain/index.ts";
import { serverTime } from "../lib/clock.ts";
import {
  openQuote,
  previewSwap,
  quoteSwap,
  type Swap,
  swapStatus,
} from "../lib/one-click/index.ts";
import { addNewestBlocks, downloadHistory } from "../useHistory.ts";

const HIDDEN_TAB_FACTOR = 6;

export interface Search {
  payouts: HistoryPayout[];
  /** The last Zcash block that was searched, or null if the newest ones could not be read. */
  to: number | null;
}

let file: History | null = null;

/** Looks for payouts to one Orchard receiver on this device. The address is not sent anywhere. */
async function searchPayouts(receiver: Uint8Array): Promise<Search> {
  try {
    file ??= await downloadHistory();
    // Always from the end of the file: the newest blocks of an earlier search may have been replaced.
    const history = await addNewestBlocks(file);
    return { payouts: findPayouts(history, receiver), to: historyRange(history).to };
  } catch {
    return { payouts: file ? findPayouts(file, receiver) : [], to: null };
  }
}

/** Waits, longer in a hidden tab, and ends early when the visitor comes back. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finished = new AbortController();
    const finish = () => {
      clearTimeout(timer);
      finished.abort();
      resolve();
    };
    const timer = setTimeout(finish, document.hidden ? ms * HIDDEN_TAB_FACTOR : ms);
    const options = { signal: finished.signal };
    signal.addEventListener("abort", finish, options);
    const comeBack = () => {
      if (!document.hidden) finish();
    };
    document.addEventListener("visibilitychange", comeBack, options);
  });
}

/** Runs a task, unless another tab is running one with the same name. Returns whether it ran. */
function runAlone(name: string, task: () => Promise<void>): Promise<boolean> {
  return navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
    if (lock) await task();
    return lock !== null;
  });
}

/** Tells when another tab changes a stored value. A null key means that it cleared everything. */
function onStorageChange(key: string, listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("storage", onStorage);
  };
}

/** Everything a payment needs from outside. Tests replace it. */
export const services = {
  connectWallet,
  watchWallet,
  isSanctioned,
  usdtBalance,
  sendUsdt,
  readTransfer,
  watchTransfer: (provider: Provider, hash: string, to: string, signal: AbortSignal) =>
    watchTransfer(walletRead(provider), hash, to, signal),
  previewSwap,
  quoteSwap: (swap: Swap) => quoteSwap(swap),
  openQuote: (stored: string) => openQuote(stored),
  swapStatus,
  serverTime,
  searchPayouts,
  // Blocked storage throws when it is read, so this happens late.
  storage: (): Pick<Storage, "getItem" | "setItem" | "removeItem"> => localStorage,
  onStorageChange,
  runAlone,
  pause,
};

export type Services = typeof services;
