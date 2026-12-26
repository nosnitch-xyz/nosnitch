import { addressWord, isHash, parseQuantity, uintWord } from "./abi.ts";
import { currentAccount } from "./connect.ts";
import {
  askWallet,
  BNB_CHAIN_ID,
  type Provider,
  readContract,
  requireBnbChain,
  WalletError,
  walletRead,
} from "./provider.ts";

/** Tether USD on BNB Chain, with 18 decimals. */
export const USDT = "0x55d398326f99059ff775485246999027b3197955";
export const TRANSFER = "0xa9059cbb";
const BALANCE_OF = "0x70a08231";

export interface Transfer {
  from: string;
  to: string;
  amount: bigint;
}

export function transferData(to: string, amount: bigint): string {
  return TRANSFER + addressWord(to) + uintWord(amount);
}

export function usdtBalance(provider: Provider, address: string): Promise<bigint> {
  return readContract(provider, USDT, BALANCE_OF, address);
}

/** Runs the transfer without sending it, and compares the BNB balance with the network fee. */
async function requireSendable(provider: Provider, call: { from: string }): Promise<void> {
  const estimate = askWallet(provider, "eth_estimateGas", [call]);
  const gas = await estimate.then(parseQuantity).catch((cause: unknown) => {
    throw new WalletError("would-fail", { cause });
  });
  const read = walletRead(provider);
  const [gasPrice, balance] = await Promise.all([
    read("eth_gasPrice", []).then(parseQuantity),
    read("eth_getBalance", [call.from, "latest"]).then(parseQuantity),
  ]);
  if (balance < gas * gasPrice) throw new WalletError("no-fee");
}

/**
 * Opens the wallet to send USDT and returns the transaction hash. `from` is the account that got the
 * quote and passed the sanctions check. After the problem "unconfirmed" the USDT may be on its way,
 * so the page must not offer to pay again.
 */
export async function sendUsdt(
  provider: Provider,
  { from, to, amount }: Transfer,
): Promise<string> {
  if (amount <= 0n) throw new RangeError("The amount must be more than zero");
  const call = { from, to: USDT, data: transferData(to, amount) };

  await requireBnbChain(provider);
  if ((await currentAccount(provider)) !== from.toLowerCase())
    throw new WalletError("wrong-account");
  await requireSendable(provider, call);

  const transaction = { ...call, value: "0x0", chainId: BNB_CHAIN_ID };
  const hash = await askWallet(provider, "eth_sendTransaction", [transaction]).catch(
    (error: unknown) => {
      // Every other code can also come from a server that did pass the transfer on.
      const wasRefused = error instanceof WalletError && error.problem === "refused";
      throw wasRefused ? error : new WalletError("unconfirmed", { cause: error });
    },
  );
  if (!isHash(hash)) throw new WalletError("unconfirmed");
  return hash.toLowerCase();
}
