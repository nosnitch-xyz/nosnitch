import { isRecord, parseQuantity } from "./abi.ts";
import type { Read } from "./public-rpc.ts";
import { transferOutcome } from "./transfer.ts";

const POLL_MS = 2_000;

type WatchResult = "succeeded" | "failed" | "replaced";

/** Returns a function that looks once, and returns null while there is no final result. */
function createCheck(read: Read, hash: string, to: string) {
  let sender: { address: unknown; nonce: bigint } | null = null;
  let wasNonceUsed = false;

  return async (): Promise<WatchResult | null> => {
    // The final block comes first. A receipt that is read after it cannot be undone any more.
    const final = await read("eth_getBlockByNumber", ["finalized", false]);
    const receipt = await read("eth_getTransactionReceipt", [hash]);
    if (isRecord(final) && isRecord(receipt)) {
      if (parseQuantity(receipt.blockNumber) > parseQuantity(final.number)) return null;
      return transferOutcome(receipt, hash, to).status === "succeeded" ? "succeeded" : "failed";
    }

    const transaction = await read("eth_getTransactionByHash", [hash]);
    if (isRecord(transaction)) {
      sender = { address: transaction.from, nonce: parseQuantity(transaction.nonce) };
      return null;
    }
    if (!sender) return null;
    const count = parseQuantity(await read("eth_getTransactionCount", [sender.address, "latest"]));
    const isNonceUsed = count > sender.nonce;
    // Two looks in a row, because servers behind one address can be a few blocks apart.
    if (isNonceUsed && wasNonceUsed) return "replaced";
    wasNonceUsed = isNonceUsed;
    return null;
  };
}

/**
 * Waits until a sent transfer is final on BNB Chain. It uses the chain's own "finalized" block
 * instead of a number of confirmations: validators finalize a block about one second after it is
 * made, and a slow finality then makes us wait instead of guess.
 *
 * "replaced" means that the wallet sped up or cancelled the transaction. The USDT may still have
 * arrived under another hash, so only the 1Click status of the deposit address tells whether the
 * invoice is paid. A wallet can also send in a way that nobody sees before the block. Then this
 * waits, so stop it with `signal` once 1Click has a final status.
 */
export async function watchTransfer(
  read: Read,
  hash: string,
  to: string,
  signal: AbortSignal,
): Promise<WatchResult> {
  const check = createCheck(read, hash.toLowerCase(), to.toLowerCase());
  for (;;) {
    signal.throwIfAborted();
    // A failed read says nothing about the transfer, so the next look tries again.
    const result = await check().catch(() => null);
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
