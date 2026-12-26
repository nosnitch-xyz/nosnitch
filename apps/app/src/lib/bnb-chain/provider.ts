import { addressWord, isRecord, parseWord } from "./abi.ts";
import type { Read } from "./public-rpc.ts";

/** The part of an EIP-1193 wallet that we use. */
export interface Provider {
  request(call: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, listener: (value: unknown) => void): unknown;
  removeListener?(event: string, listener: (value: unknown) => void): unknown;
}

const MESSAGES = {
  refused: "You declined the request in your wallet.",
  busy: "Your wallet is still waiting for an answer. Open it and finish that request first.",
  "unknown-chain": "Your wallet does not know BNB Chain. Add it in your wallet and try again.",
  "wrong-chain": "Your wallet is on another network. Switch it to BNB Chain and try again.",
  "wrong-account": "Your wallet switched to another account. Switch back to pay this quote.",
  "no-fee": "You do not have enough BNB for the network fee. Add some BNB and try again.",
  "would-fail":
    "A test run of this transfer failed, so nothing was sent. Check that you have enough USDT and try again.",
  unconfirmed:
    "Your wallet did not confirm the transfer, but it may have been sent. Check the activity in your wallet, and do not pay again.",
  failed: "Your wallet could not answer. Try again.",
};

export type WalletProblem = keyof typeof MESSAGES;

/** `message` is written for the user. `cause` holds what the wallet said. */
export class WalletError extends Error {
  readonly problem: WalletProblem;

  constructor(problem: WalletProblem, options?: ErrorOptions) {
    super(MESSAGES[problem], options);
    this.name = "WalletError";
    this.problem = problem;
  }
}

const PROBLEMS = new Map<unknown, WalletProblem>([
  [4001, "refused"],
  [-32002, "busy"],
  [4902, "unknown-chain"],
]);

function toWalletError(error: unknown): WalletError {
  const { code, data } = isRecord(error) ? error : {};
  // Some wallets, such as MetaMask on phones, wrap the error that has the real code.
  const original = isRecord(data) && isRecord(data.originalError) ? data.originalError.code : null;
  const problem = PROBLEMS.get(original) ?? PROBLEMS.get(code) ?? "failed";
  return new WalletError(problem, { cause: error });
}

export async function askWallet(
  provider: Provider,
  method: string,
  params?: unknown[],
): Promise<unknown> {
  try {
    return await provider.request(params ? { method, params } : { method });
  } catch (error) {
    throw toWalletError(error);
  }
}

export const BNB_CHAIN_ID = "0x38";

export function isBnbChain(chainId: unknown): boolean {
  return Number(chainId) === Number(BNB_CHAIN_ID);
}

export async function requireBnbChain(provider: Provider): Promise<void> {
  if (!isBnbChain(await askWallet(provider, "eth_chainId"))) throw new WalletError("wrong-chain");
}

/** Reads through the wallet, which answers for the chain it is on. So every read checks the chain. */
export function walletRead(provider: Provider): Read {
  return async (method, params) => {
    await requireBnbChain(provider);
    return askWallet(provider, method, params);
  };
}

/** Calls a contract function that takes one address and returns one 32-byte value. */
export async function readContract(
  provider: Provider,
  contract: string,
  selector: string,
  address: string,
): Promise<bigint> {
  const call = { to: contract, data: selector + addressWord(address) };
  return parseWord(await walletRead(provider)("eth_call", [call, "latest"]));
}
