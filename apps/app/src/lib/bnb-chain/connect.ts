import { isAddress } from "./abi.ts";
import {
  askWallet,
  BNB_CHAIN_ID,
  isBnbChain,
  type Provider,
  requireBnbChain,
  WalletError,
} from "./provider.ts";
import { PUBLIC_SERVERS } from "./public-rpc.ts";

const BNB_CHAIN = {
  chainId: BNB_CHAIN_ID,
  chainName: "BNB Smart Chain",
  nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
  rpcUrls: PUBLIC_SERVERS,
  blockExplorerUrls: ["https://bscscan.com"],
};

/** Wallets list the account in use first. */
function firstAccount(accounts: unknown): string | null {
  const first: unknown = Array.isArray(accounts) ? accounts[0] : null;
  return isAddress(first) ? first.toLowerCase() : null;
}

export async function currentAccount(provider: Provider): Promise<string | null> {
  return firstAccount(await askWallet(provider, "eth_accounts"));
}

async function switchToBnbChain(provider: Provider): Promise<void> {
  const switchChain = () =>
    askWallet(provider, "wallet_switchEthereumChain", [{ chainId: BNB_CHAIN_ID }]);
  try {
    await switchChain();
  } catch (error) {
    if (!(error instanceof WalletError) || error.problem !== "unknown-chain") throw error;
    await askWallet(provider, "wallet_addEthereumChain", [BNB_CHAIN]);
    // EIP-3085 lets a wallet add a chain without switching to it.
    await switchChain();
  }
}

/** Asks for an account and moves the wallet to BNB Chain. Returns the address in lower case. */
export async function connectWallet(provider: Provider): Promise<string> {
  const account = firstAccount(await askWallet(provider, "eth_requestAccounts"));
  if (!account) throw new WalletError("failed");
  if (!isBnbChain(await askWallet(provider, "eth_chainId"))) await switchToBnbChain(provider);
  await requireBnbChain(provider);
  return account;
}

/** Reports changes the user makes in the wallet. No account means the user disconnected. */
export function watchWallet(
  provider: Provider,
  onAccount: (account: string | null) => void,
  onChain: (isOnBnbChain: boolean) => void,
): () => void {
  const accountsChanged = (accounts: unknown) => {
    onAccount(firstAccount(accounts));
  };
  const chainChanged = (chainId: unknown) => {
    onChain(isBnbChain(chainId));
  };
  provider.on?.("accountsChanged", accountsChanged);
  provider.on?.("chainChanged", chainChanged);
  return () => {
    provider.removeListener?.("accountsChanged", accountsChanged);
    provider.removeListener?.("chainChanged", chainChanged);
  };
}
