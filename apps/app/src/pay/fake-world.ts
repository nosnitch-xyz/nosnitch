import { mock } from "node:test";
import { type HistoryPayout, orchardAddress, parseAddress } from "@nosnitch/zcash";
import vectors from "../../../../packages/zcash/src/test-vectors/unified-address.json" with {
  type: "json",
};
import type { Provider } from "../lib/bnb-chain/index.ts";
import type { Invoice } from "../lib/invoice-link.ts";
import type { FreshQuote, Quote, Swap, SwapStatus } from "../lib/one-click/index.ts";
import { Payment } from "./payment.ts";
import type { Services } from "./services.ts";

export const MINUTE = 60_000;
export const NOW = Date.UTC(2026, 11, 27, 12);
export const PAYER = "0x40207fdaa6015a765e5be0a7571823f11173eed5";
export const HASH = `0x${"ab".repeat(32)}`;
/** A transaction in 1Click's list that sent no USDT to the deposit address. */
export const REFUND_TX = `0x${"cd".repeat(32)}`;
export const USDT = 10n ** 18n;
export const MIN_ZATOSHI = 2_400_000n;
/** The nth test address, as our invoice page writes it. */
function testAddress(nth: number): string {
  const address = parseAddress(vectors[nth]?.address ?? "");
  if (address?.kind !== "shielded" || !address.orchard) throw new Error("Not an Orchard address");
  return orchardAddress(address.orchard);
}

export const invoice: Invoice = {
  address: testAddress(0),
  amount: "20",
  created: NOW / 1000 - 3600,
  from: "Ana",
  note: "Logo",
};

export const PAYOUT = { zatoshi: 2_427_000n, height: 3_700_004, time: NOW / 1000 + 300 };

export const otherAddress = testAddress(1);

type Known = Exclude<SwapStatus, { status: "NOT_FOUND" }>;

export function swap(status: Known["status"], details: Partial<Known> = {}): SwapStatus {
  const nothing = { deposited: null, amountIn: null, amountOut: null, refunded: null };
  return { status, ...nothing, originTxs: [], destinationTxs: [], ...details };
}

const provider: Provider = { request: () => Promise.reject(new Error("Not used")) };

export const never = () => new Promise<never>(() => undefined);

/** The deposit address of the nth quote. */
export const deposit = (nth: number) => `0x${String(nth).padStart(40, "0")}`;

/** Lets everything that is not waiting for a timer finish. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 100; i++) await Promise.resolve();
}

/**
 * One browser, 1Click, and both chains. `open` opens a tab, and all tabs share the storage. A test
 * changes the public fields to make something happen, and reads `log` to see what was done.
 */
export class FakeWorld {
  readonly log: string[] = [];
  readonly stored = new Map<string, string>();
  /** The deposit address of every transfer that a wallet sent. */
  readonly sent: string[] = [];
  account = PAYER;
  swapStatus = () => Promise.resolve(swap("PENDING_DEPOSIT"));
  sendUsdt: (to: string) => Promise<string> = () => Promise.resolve(HASH);
  watchTransfer: Services["watchTransfer"] = never;
  /** What BNB Chain says about the transfer of the USDT. */
  transfer: "succeeded" | "not-mined" | "not-found" = "succeeded";
  serverTime = () => Promise.resolve(Date.now());
  isSanctioned = () => Promise.resolve(false);
  payouts: HistoryPayout[] = [];
  height: number | null = 3_700_000;
  balances = new Map([[PAYER, 100n * USDT]]);
  amountOut = 2_420_000n;
  valueKept = 0.98;
  storage: "works" | "is blocked" | "is full" | "drops writes" = "works";
  /** Whether tabs hear about changes that another tab makes. */
  isHeard = true;
  onAccount: (account: string | null) => void = () => undefined;
  onChain: (isOnBnbChain: boolean) => void = () => undefined;
  readonly #quotes = new Map<string, Quote>();
  readonly #locks = new Set<string>();
  readonly #tabs = new Set<{ listener: () => void }>();

  /** Opens the invoice in a new tab. */
  async open(opened = invoice) {
    const tab = { listener: () => undefined };
    this.#tabs.add(tab);
    const payment = new Payment(opened, this.#services(tab));
    const close = payment.start();
    await settle();
    return {
      payment,
      close: () => {
        this.#tabs.delete(tab);
        close();
      },
      get step() {
        const state = payment.getState();
        return state.step === "unpaid" ? `unpaid/${state.wallet.status}` : state.step;
      },
      get problem() {
        const state = payment.getState();
        return state.step === "unpaid" ? state.problem?.problem : undefined;
      },
      connect: async () => {
        void payment.connect(provider);
        await settle();
      },
      pay: async () => {
        void payment.pay();
        await settle();
      },
    };
  }

  /** Opens a tab, connects the wallet, and pays. */
  async pay() {
    const tab = await this.open();
    await tab.connect();
    await tab.pay();
    return tab;
  }

  count(entry: string): number {
    return this.log.filter((logged) => logged.startsWith(entry)).length;
  }

  /** Moves the clock, and with it every timer. */
  async wait(ms: number): Promise<void> {
    const step = 10_000;
    for (let waited = 0; waited < ms; waited += step) {
      mock.timers.tick(step);
      await settle();
    }
  }

  readonly #quote = (request: Swap): Promise<FreshQuote> => {
    this.log.push("quote");
    const number = this.#quotes.size + 1;
    const quote = {
      ...request,
      amountOut: this.amountOut,
      minAmountOut: MIN_ZATOSHI,
      seconds: 150,
      valueKept: this.valueKept,
      depositAddress: deposit(number),
      stored: `signed-${String(number)}`,
    };
    this.#quotes.set(quote.stored, quote);
    const now = Date.now();
    return Promise.resolve({
      ...quote,
      sendBefore: now + 22 * MINUTE,
      refundStart: now + 30 * MINUTE,
    });
  };

  #storage(tab: object) {
    if (this.storage === "is blocked") throw new DOMException("Blocked", "SecurityError");
    const changed = () => {
      for (const other of this.#tabs) if (other !== tab && this.isHeard) other.listener();
    };
    return {
      getItem: (key: string) => this.stored.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (this.storage === "is full") throw new DOMException("Full", "QuotaExceededError");
        if (this.storage === "drops writes") return;
        this.stored.set(key, value);
        if (!key.endsWith("-test")) {
          const isSent = value.includes('"mayBeSent":true');
          this.log.push(isSent ? "save as sent" : "save");
          changed();
        }
      },
      removeItem: (key: string) => {
        this.stored.delete(key);
        if (!key.endsWith("-test")) changed();
      },
    };
  }

  #services(tab: { listener: () => void }): Services {
    return {
      connectWallet: () => Promise.resolve(this.account),
      watchWallet: (_provider, onAccount, onChain) => {
        this.onAccount = onAccount;
        this.onChain = onChain;
        return () => undefined;
      },
      isSanctioned: () => this.isSanctioned(),
      usdtBalance: (_provider, address) => Promise.resolve(this.balances.get(address) ?? 0n),
      sendUsdt: async (_provider, { from, to, amount }) => {
        this.log.push(`wallet: ${String(amount / USDT)} USDT from ${from.slice(0, 6)}`);
        const hash = await this.sendUsdt(to);
        this.sent.push(to);
        return hash;
      },
      readTransfer: (hash, to) => {
        const block = { block: 1, time: 1 };
        if (hash === REFUND_TX) return Promise.resolve({ status: "unrelated", ...block });
        if (this.transfer !== "succeeded") return Promise.resolve({ status: this.transfer });
        const amount = hash === HASH ? 20n * USDT : USDT;
        return Promise.resolve({ status: "succeeded", from: PAYER, to, amount, ...block });
      },
      watchTransfer: (...parameters) => this.watchTransfer(...parameters),
      previewSwap: () => {
        this.log.push("preview");
        return Promise.resolve({
          amountOut: this.amountOut,
          minAmountOut: MIN_ZATOSHI,
          seconds: 150,
          valueKept: this.valueKept,
        });
      },
      quoteSwap: this.#quote,
      // Like a real signature: only text that 1Click made opens.
      openQuote: (stored) => this.#quotes.get(stored) ?? null,
      swapStatus: () => this.swapStatus(),
      serverTime: () => this.serverTime(),
      searchPayouts: () => Promise.resolve({ payouts: this.payouts, to: this.height }),
      storage: () => this.#storage(tab),
      onStorageChange: (_key, listener) => {
        tab.listener = listener;
        return () => undefined;
      },
      runAlone: async (name, task) => {
        if (this.#locks.has(name)) return false;
        this.#locks.add(name);
        await task().finally(() => this.#locks.delete(name));
        return true;
      },
      pause: (ms, signal) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
          signal.addEventListener("abort", () => {
            resolve();
          });
        }),
    };
  }
}
