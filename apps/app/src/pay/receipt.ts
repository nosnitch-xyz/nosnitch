import type { Invoice } from "../lib/invoice-link.ts";
import { encodeReceipt } from "../lib/receipt-link.ts";
import type { SavedPayment } from "./saved-payment.ts";
import type { Services } from "./services.ts";

type ReadTransfer = Services["readTransfer"];

/**
 * Finds the transaction that brought the USDT. 1Click decides, because a wallet can replace the one
 * it told us about. Its list can also hold a refund.
 */
async function findDeposit(
  { hash, quote }: SavedPayment,
  originTxs: string[],
  readTransfer: ReadTransfer,
): Promise<string | null> {
  const candidates = originTxs.map((tx) => tx.toLowerCase());
  if (hash && (candidates.length === 0 || candidates.includes(hash))) return hash;
  if (candidates.length === 1) return candidates[0] ?? null;
  for (const candidate of candidates) {
    const found = await readTransfer(candidate, quote.depositAddress).catch(() => null);
    if (found?.status === "succeeded" && found.amount >= quote.amount) return candidate;
  }
  return null;
}

/** Writes the receipt as the part of its link after "#". Returns null if the evidence is not complete. */
export async function createReceipt(
  invoice: Invoice,
  saved: SavedPayment,
  originTxs: string[],
  height: number,
  readTransfer: ReadTransfer,
): Promise<string | null> {
  const transfer = await findDeposit(saved, originTxs, readTransfer);
  try {
    return transfer && encodeReceipt({ invoice, quote: saved.quote.stored, transfer, height });
  } catch {
    return null; // 1Click named something that is not a BNB Chain transaction.
  }
}
