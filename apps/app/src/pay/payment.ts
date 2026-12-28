import { type HistoryPayout, parseAddress } from "@nosnitch/zcash";
import { formatUsdt, type Provider, parseUsdt, WalletError } from "../lib/bnb-chain/index.ts";
import { earliestPayment, type Invoice } from "../lib/invoice-link.ts";
import { isBadPrice, type Price, type Swap } from "../lib/one-click/index.ts";
import { followPayment } from "./follow.ts";
import { PaymentError, type Problem, toProblem } from "./problem.ts";
import { canStillSend, type SavedPayment, SavedPayments } from "./saved-payment.ts";
import { sendPayment } from "./send.ts";
import { services as realServices, type Search, type Services } from "./services.ts";
import type { State, Unpaid, WalletState } from "./state.ts";

const NO_WALLET: WalletState = { status: "none" };
/** After these problems the page checks the wallet again before it shows the pay button. */
const NEEDS_NEW_CHECK = new Set([
  "wrong-account",
  "wrong-chain",
  "deposit-found",
  "other-tab",
  "bad-price",
]);

interface ConnectedWallet {
  provider: Provider;
  account: string;
}

/**
 * The payment of one invoice, as a state machine. The page shows `getState` and calls the methods.
 *
 * Two rules keep the money safe. A payment is saved before the wallet opens. And while a saved
 * payment may have been sent, no state offers to pay, until 1Click reports a final status or its
 * deposit window has passed without a deposit.
 */
export class Payment {
  readonly #invoice: Invoice;
  readonly #services: Services;
  readonly #store: SavedPayments;
  readonly #amount: bigint;
  readonly #receiver: Uint8Array;
  readonly #listeners = new Set<() => void>();
  #state: State = { step: "searching" };
  #earlier: HistoryPayout[] = [];
  #wallet: ConnectedWallet | null = null;
  #unwatchWallet: (() => void) | null = null;
  #isRunning = false;
  #isPaying = false;
  /** Every flow gets its own signal, and a new flow stops the one before. */
  #flow = new AbortController();

  constructor(invoice: Invoice, services: Services = realServices) {
    const amount = parseUsdt(invoice.amount);
    const address = parseAddress(invoice.address);
    if (amount === null || address?.kind !== "shielded" || !address.orchard)
      throw new RangeError("Not a valid invoice");
    this.#invoice = invoice;
    this.#services = services;
    this.#store = new SavedPayments(invoice, services);
    this.#amount = amount;
    this.#receiver = address.orchard;
  }

  getState = (): State => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  start(): () => void {
    this.#isRunning = true;
    const stopListening = this.#services.onStorageChange(this.#store.key, () => {
      this.resume();
    });
    this.resume();
    return () => {
      this.#isRunning = false;
      this.#flow.abort();
      this.#unwatchWallet?.();
      this.#wallet = null;
      stopListening();
    };
  }

  /** Goes to the state that fits the saved payment. Also the answer to "check again". */
  resume(problem: Problem | null = null): void {
    if (!this.#isRunning || this.#isPaying) return;
    const saved = this.#store.load();
    if (saved === "unreadable") {
      this.#begin();
      this.#set({ step: "unreadable" });
    } else if (saved?.mayBeSent) void this.#follow(saved);
    else void this.#offer(problem);
  }

  /** Connects a wallet, or the same one again after a problem. */
  async connect(provider = this.#wallet?.provider): Promise<void> {
    const state = this.#state;
    if (state.step !== "unpaid" || state.wallet.status === "no-storage" || !provider) return;
    const signal = this.#begin();
    this.#unwatchWallet?.();
    this.#wallet = null;
    this.#setUnpaid({ status: "connecting" });
    try {
      const account = await this.#services.connectWallet(provider);
      if (signal.aborted) return;
      this.#wallet = { provider, account };
      this.#unwatchWallet = this.#services.watchWallet(
        provider,
        (changed) => {
          this.#accountChanged(changed);
        },
        (isOnBnbChain) => {
          this.#chainChanged(isOnBnbChain);
        },
      );
      await this.#checkWallet(signal, this.#wallet);
    } catch (error) {
      if (!signal.aborted) this.#setUnpaid(NO_WALLET, toProblem(error));
    }
  }

  /** Goes back to the list of wallets. */
  disconnect(): void {
    if (this.#state.step !== "unpaid") return;
    this.#begin();
    this.#unwatchWallet?.();
    this.#wallet = null;
    this.#setUnpaid(NO_WALLET);
  }

  /** Sends the USDT, unless something says that it should not or need not be sent. */
  async pay(): Promise<void> {
    const before = this.#state;
    const wallet = this.#wallet;
    if (before.step !== "unpaid" || before.wallet.status !== "ready" || !wallet) return;
    const { price } = before.wallet;
    this.#begin();
    this.#isPaying = true;
    this.#set({ step: "preparing" });
    let problem: Problem | null = null;
    try {
      const wasAlone = await this.#services.runAlone(this.#store.key, () =>
        sendPayment({
          swap: this.#swap(wallet.account),
          price,
          provider: wallet.provider,
          store: this.#store,
          services: this.#services,
          search: () => this.#search(),
          onConfirm: (saved) => {
            this.#set({ step: "confirming", saved });
          },
        }),
      );
      // The other tab may have saved its payment while this one was not listening.
      if (!wasAlone && !this.#isSaved()) problem = new PaymentError("other-tab");
    } catch (error) {
      problem = toProblem(error);
    }
    this.#isPaying = false;
    if (problem) this.#backToWallet(before, wallet.account, price, problem);
    else this.resume();
  }

  /** Says whether this browser has a payment that may have been sent. */
  #isSaved(): boolean {
    const saved = this.#store.load();
    return saved === "unreadable" || saved?.mayBeSent === true;
  }

  /** Deletes a finished payment from this browser. After a refund, the invoice can be paid again. */
  forget(): void {
    if (!["paid", "refunded", "failed"].includes(this.#state.step)) return;
    this.#store.remove();
    this.resume();
  }

  #set(state: State): void {
    this.#state = state;
    for (const notify of this.#listeners) notify();
  }

  #setUnpaid(wallet: WalletState, problem: Problem | null = null): void {
    this.#set({ step: "unpaid", earlier: this.#earlier, wallet, problem });
  }

  #begin(): AbortSignal {
    this.#flow.abort();
    this.#flow = new AbortController();
    return this.#flow.signal;
  }

  async #search(): Promise<Search & { fitting: HistoryPayout[] }> {
    const search = await this.#services.searchPayouts(this.#receiver);
    const since = earliestPayment(this.#invoice);
    this.#earlier = search.payouts.filter(({ time }) => time < since);
    return { ...search, fitting: search.payouts.filter(({ time }) => time >= since) };
  }

  /** Offers to pay, if there is no payout yet. The address is for one invoice, so any payout counts. */
  async #offer(problem: Problem | null): Promise<void> {
    const signal = this.#begin();
    this.#set({ step: "searching" });
    const { fitting, to } = await this.#search();
    if (signal.aborted) return;
    if (fitting.length > 0) this.#set({ step: "paid-before", payouts: fitting });
    else if (to === null) this.#set({ step: "unknown" });
    else if (!this.#store.isWorking()) this.#setUnpaid({ status: "no-storage" });
    else if (this.#wallet) await this.#checkWallet(signal, this.#wallet, problem);
    else this.#setUnpaid(NO_WALLET, problem);
  }

  /** Asks nobody else about an account before the sanctions list has cleared it. */
  async #checkWallet(
    signal: AbortSignal,
    { provider, account }: ConnectedWallet,
    earlierProblem: Problem | null = null,
  ): Promise<void> {
    this.#setUnpaid({ status: "checking", account }, earlierProblem);
    let wallet: WalletState = { status: "blocked", account };
    let problem = earlierProblem;
    try {
      const isListed = await this.#services.isSanctioned(provider, account).catch(() => {
        throw new PaymentError("list-unclear");
      });
      if (isListed) throw new PaymentError("listed");
      signal.throwIfAborted();
      const balance = await this.#services.usdtBalance(provider, account);
      if (balance < this.#amount)
        throw new PaymentError(
          "too-little-usdt",
          `This account has ${formatUsdt(balance)} USDT on BNB Chain, and the invoice needs ${this.#invoice.amount}. Add USDT or switch to another account.`,
        );
      signal.throwIfAborted();
      // 1Click learns the account here, so accounts that cannot pay do not get this far.
      const price =
        this.#openOffer(account) ?? (await this.#services.previewSwap(this.#swap(account)));
      if (isBadPrice(price)) throw new PaymentError("bad-price");
      wallet = { status: "ready", account, price };
    } catch (error) {
      problem = toProblem(error);
    }
    if (!signal.aborted) this.#setUnpaid(wallet, problem);
  }

  async #follow(saved: SavedPayment): Promise<void> {
    const signal = this.#begin();
    const problem = await followPayment(saved, {
      invoice: this.#invoice,
      receiver: this.#receiver,
      provider: this.#wallet?.provider,
      services: this.#services,
      signal,
      show: (state) => {
        if (!signal.aborted) this.#set(state);
      },
    });
    if (!problem || signal.aborted) return;
    if (problem.problem === "transfer-failed")
      this.#store.save({ ...saved, mayBeSent: false, hash: null });
    await this.#offer(problem);
  }

  #accountChanged(account: string | null): void {
    if (this.#state.step !== "unpaid" || !this.#wallet || account === this.#wallet.account) return;
    const signal = this.#begin();
    this.#wallet = account ? { ...this.#wallet, account } : null;
    if (this.#wallet) void this.#checkWallet(signal, this.#wallet);
    else this.#setUnpaid(NO_WALLET);
  }

  #chainChanged(isOnBnbChain: boolean): void {
    if (this.#state.step !== "unpaid" || !this.#wallet) return;
    const signal = this.#begin();
    const { account } = this.#wallet;
    if (isOnBnbChain) void this.#checkWallet(signal, this.#wallet);
    else this.#setUnpaid({ status: "blocked", account }, new WalletError("wrong-chain"));
  }

  #swap(account: string): Swap {
    const { address } = this.#invoice;
    return { from: "USDT", amount: this.#amount, recipient: address, refundTo: account };
  }

  /** A saved quote that was not used yet, and can still be paid from this account. */
  #openOffer(account: string): Price | null {
    const saved = this.#store.load();
    if (saved === null || saved === "unreadable") return null;
    return canStillSend(saved, account) ? saved.quote : null;
  }

  #backToWallet(before: Unpaid, account: string, price: Price, problem: Problem): void {
    const wallet: WalletState = NEEDS_NEW_CHECK.has(problem.problem)
      ? { status: "blocked", account }
      : { status: "ready", account, price: this.#openOffer(account) ?? price };
    this.#set({ ...before, wallet, problem });
  }
}
