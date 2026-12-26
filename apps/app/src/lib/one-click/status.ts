import { callOneClick, isRecord, OneClickError, toUnits } from "./client.ts";

const STATUSES = [
  "PENDING_DEPOSIT",
  "KNOWN_DEPOSIT_TX",
  "INCOMPLETE_DEPOSIT",
  "PROCESSING",
  "SUCCESS",
  "REFUNDED",
  "FAILED",
] as const;

/** Amounts are in smallest units, and null until 1Click knows them. */
export type SwapStatus =
  | { status: "NOT_FOUND" }
  | {
      status: (typeof STATUSES)[number];
      /** What arrived at the deposit address. */
      deposited: bigint | null;
      amountIn: bigint | null;
      amountOut: bigint | null;
      /** What went back to the refund address: everything, or the part above the quoted amount. */
      refunded: bigint | null;
      /** The deposit, and the refund if there is one. */
      originTxs: string[];
      destinationTxs: string[];
    };

function readAmount(value: unknown): bigint | null {
  return value === null || value === undefined ? null : toUnits(value);
}

function readHash(tx: unknown): string {
  if (isRecord(tx) && typeof tx.hash === "string") return tx.hash;
  throw new OneClickError("unexpected", `Not a transaction: ${JSON.stringify(tx)}`);
}

function readHashes(value: unknown): string[] {
  return Array.isArray(value) ? value.map(readHash) : [];
}

/** Asks how far the swap of a deposit address is. The answer is not signed. */
export async function swapStatus(depositAddress: string): Promise<SwapStatus> {
  const query = new URLSearchParams({ depositAddress });
  const answer = await callOneClick(`status?${query.toString()}`);
  if (!answer) return { status: "NOT_FOUND" };

  const status = STATUSES.find((name) => name === answer.status);
  const details = answer.swapDetails;
  if (!status || !isRecord(details)) throw new OneClickError("unexpected", JSON.stringify(answer));
  return {
    status,
    deposited: readAmount(details.depositedAmount),
    amountIn: readAmount(details.amountIn),
    amountOut: readAmount(details.amountOut),
    refunded: readAmount(details.refundedAmount),
    originTxs: readHashes(details.originChainTxHashes),
    destinationTxs: readHashes(details.destinationChainTxHashes),
  };
}
