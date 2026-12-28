import type { BrowserContext, Page } from "@playwright/test";
import { USDT } from "./one-click.ts";
import { now } from "./zcash-network.ts";

export const ACCOUNT = "0x40207fdaa6015a765e5be0a7571823f11173eed5";
export const HASH = `0x${"ab".repeat(32)}`;
const TRANSFER_EVENT = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const IS_SANCTIONED = "0xdf592f7d";
const BLOCK_HASH = `0x${"ee".repeat(32)}`;

interface Call {
  from: string;
  to: string;
  data: string;
}

const hex = (value: bigint | number) => `0x${value.toString(16)}`;
const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}`;
const wordOf = (address: string) => word(BigInt(address));

class Refusal extends Error {
  readonly code: number;
  constructor(code: number) {
    super("The wallet said no");
    this.code = code;
  }
}

const hang = () => new Promise<never>(() => undefined);

/** Runs in the page. Every wallet passes its questions on to the test. */
function announceWallets() {
  const events = new EventTarget();
  const listeners = new Map<unknown, EventListener>();
  const provider = {
    on: (event: string, listener: (value: unknown) => void) => {
      const onEvent = (sent: Event) => {
        listener((sent as CustomEvent<unknown>).detail);
      };
      listeners.set(listener, onEvent);
      events.addEventListener(event, onEvent);
    },
    removeListener: (event: string, listener: (value: unknown) => void) => {
      events.removeEventListener(event, listeners.get(listener) ?? null);
    },
    request: async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
      const { result, code } = await window.askTestWallet(method, params);
      if (code) throw Object.assign(new Error("The wallet said no"), { code });
      return result;
    },
  };
  window.tellPage = (event, value) => {
    events.dispatchEvent(new CustomEvent(event, { detail: value }));
  };
  const announce = async () => {
    const { result } = await window.askTestWallet("test_names", []);
    for (const name of result as string[]) {
      const detail = { info: { uuid: name, name, icon: "", rdns: "test" }, provider };
      window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
    }
  };
  window.addEventListener("eip6963:requestProvider", () => void announce());
}

declare global {
  interface Window {
    askTestWallet: (
      method: string,
      params: unknown[],
    ) => Promise<{ result?: unknown; code?: number }>;
    tellPage: (event: string, value: unknown) => void;
  }
}

/** One wallet with one account, and BNB Chain as it sees it. All tabs share it. */
export class BnbWallet {
  /** The wallets in the browser. They all lead here. */
  names = ["Test Wallet"];
  chain = "0x38";
  usdt = 100n * USDT;
  bnb = 10n ** 18n;
  isSanctioned = false;
  onConnect: "accept" | "hang" = "accept";
  onSwitch: "accept" | "decline" = "accept";
  onSend: "accept" | "decline" | "hang" | "fail" = "accept";
  /** What became of the transfer. */
  transfer: "pending" | "succeeded" | "failed" | "replaced" = "pending";
  /** USDT that others sent to a deposit address, by address in lowercase. */
  readonly deposits = new Map<string, bigint>();
  readonly sent: Call[] = [];
  /** The names of all questions so far. */
  readonly asked: string[] = [];

  async install(context: BrowserContext): Promise<void> {
    await context.exposeFunction("askTestWallet", async (method: string, params: unknown[]) => {
      try {
        return { result: await this.#answer(method, params) };
      } catch (error) {
        if (error instanceof Refusal) return { code: error.code };
        throw error;
      }
    });
    await context.addInitScript(announceWallets);
  }

  /** The person changes the network in the wallet. */
  async changeChain(page: Page, chain: string): Promise<void> {
    this.chain = chain;
    await page.evaluate((id) => {
      window.tellPage("chainChanged", id);
    }, chain);
  }

  get #isMined(): boolean {
    return this.transfer === "succeeded" || this.transfer === "failed";
  }

  /** What a public BNB Chain server knows. It needs no wallet. */
  publicAnswer(method: string): unknown {
    const call = this.#isMined ? this.sent.at(-1) : undefined;
    if (!call) return null;
    if (method === "eth_getTransactionByHash")
      return { hash: HASH, blockHash: BLOCK_HASH, from: call.from, to: call.to, input: call.data };
    if (method === "eth_getBlockByHash")
      return { hash: BLOCK_HASH, number: hex(100), timestamp: hex(now()) };
    return this.#receipt(call);
  }

  #receipt({ from, to, data }: Call) {
    const topics = [TRANSFER_EVENT, wordOf(from), `0x${data.slice(10, 74)}`];
    return {
      transactionHash: HASH,
      blockHash: BLOCK_HASH,
      blockNumber: hex(100),
      status: this.transfer === "failed" ? "0x0" : "0x1",
      logs:
        this.transfer === "failed" ? [] : [{ address: to, topics, data: `0x${data.slice(74)}` }],
    };
  }

  async #send(call: Call): Promise<string> {
    if (this.onSend === "decline") throw new Refusal(4001);
    if (this.onSend === "fail") throw new Refusal(-32603);
    if (this.onSend === "hang") await hang();
    this.sent.push(call);
    return HASH;
  }

  /** The two contract reads of the app: Chainalysis' list, and a balance of USDT. */
  #read({ data }: Call): string {
    if (data.startsWith(IS_SANCTIONED)) return word(this.isSanctioned ? 1n : 0n);
    const address = `0x${data.slice(-40)}`;
    return word(address === ACCOUNT ? this.usdt : (this.deposits.get(address) ?? 0n));
  }

  #answer(method: string, params: unknown[]): unknown {
    this.asked.push(method);
    const call = params[0] as Call;
    const answers: Record<string, () => unknown> = {
      test_names: () => this.names,
      eth_requestAccounts: () => (this.onConnect === "hang" ? hang() : [ACCOUNT]),
      eth_accounts: () => [ACCOUNT],
      eth_chainId: () => this.chain,
      wallet_switchEthereumChain: () => {
        if (this.onSwitch === "decline") throw new Refusal(4001);
        this.chain = "0x38";
        return null;
      },
      eth_call: () => this.#read(call),
      eth_estimateGas: () => hex(60_000),
      eth_gasPrice: () => hex(100_000_000),
      eth_getBalance: () => hex(this.bnb),
      eth_sendTransaction: () => this.#send(call),
      eth_getBlockByNumber: () => ({ number: hex(200) }),
      eth_getTransactionReceipt: () => {
        const last = this.sent.at(-1);
        return this.#isMined && last ? this.#receipt(last) : null;
      },
      eth_getTransactionByHash: () =>
        this.transfer === "replaced" ? null : { from: ACCOUNT, nonce: "0x1" },
      eth_getTransactionCount: () => (this.transfer === "replaced" ? "0x2" : "0x1"),
    };
    const answer = answers[method];
    if (!answer) throw new Error(`The test wallet has no ${method}`);
    return answer();
  }
}
