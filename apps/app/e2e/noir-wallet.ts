import type { BrowserContext } from "@playwright/test";
import { ALICE, ALICE_KEY } from "./zcash-network.ts";

type Reply = { result: unknown } | { code: number; message: string };

declare global {
  interface Window {
    askTestNoirWallet: (method: string, params: unknown[]) => Promise<Reply>;
  }
}

/** Runs in the page. It looks like the extension, and passes every question on to the test. */
function addNoirWallet() {
  const request = async ({ method, params = [] }: { method: string; params?: unknown[] }) => {
    const reply = await window.askTestNoirWallet(method, params);
    if ("result" in reply) return reply.result;
    throw Object.assign(new Error(reply.message), { code: reply.code });
  };
  Object.assign(window, { noirwallet: { zcash: { request } } });
}

/** NoirWallet as version 2.3.1 behaves. */
export class NoirWallet {
  /** The payments it was asked for. */
  readonly payments: unknown[] = [];
  #isConnected = false;
  #declinesConnection = false;
  #declinesViewingKey = false;
  #answer: ((reply: Reply) => void) | null = null;

  async install(context: BrowserContext): Promise<void> {
    await context.exposeFunction("askTestNoirWallet", (method: string, params: unknown[]) =>
      this.#reply(method, params),
    );
    await context.addInitScript(addNoirWallet);
  }

  /** The person says no to the next request to connect. */
  declineConnection(): void {
    this.#declinesConnection = true;
  }

  /** The person closes the next warning about the viewing key. */
  declineViewingKey(): void {
    this.#declinesViewingKey = true;
  }

  /** The person answers the open request to pay. */
  confirm(): void {
    this.#answer?.({ result: "ab".repeat(32) });
  }

  // NoirWallet uses one code for all problems with Zcash. Only the text tells them apart.
  decline(): void {
    this.#answer?.({ code: -32603, message: "User rejected the transaction" });
  }

  timeOut(): void {
    this.#answer?.({ code: 4900, message: "Noir Wallet request timed out." });
  }

  #reply(method: string, params: unknown[]): Reply | Promise<Reply> {
    const account = { shielded: ALICE.full };
    if (method === "zcash_getAccounts") return { result: this.#isConnected ? account : null };
    if (method === "zcash_requestAccounts") {
      if (this.#declinesConnection) {
        this.#declinesConnection = false;
        return { code: -32603, message: "User rejected the request" };
      }
      this.#isConnected = true;
      return { result: account };
    }
    if (method === "zcash_exportViewingKey") {
      if (!this.#declinesViewingKey) return { result: ALICE_KEY };
      this.#declinesViewingKey = false;
      return { code: -32603, message: "User rejected the viewing key request" };
    }
    this.payments.push(...params);
    return new Promise((resolve) => {
      this.#answer = resolve;
    });
  }
}
