import { bridgePayouts, chainHeight, type MinedPayout } from "@nosnitch/zcash";

const SPAN = 250;

/**
 * Which blocks to read for a payout, so that the light server cannot tell which payout is meant. A
 * range with the payout in its middle, or one that ends with it, would give it away. So the chain is
 * cut into fixed parts of 250 blocks, about 20 payouts each, and everyone with a payout in the same
 * part asks the same question. The part that is still growing belongs to the one before it.
 */
export function rangeAround(height: number, tip: number): { from: number; to: number } {
  const newest = tip + 1 - ((tip + 1) % SPAN) - SPAN;
  const from = Math.min(height - (height % SPAN), newest);
  return { from, to: from === newest ? tip : from + SPAN - 1 };
}

/** Reads all bridge payouts of the part of the chain that contains this block. */
export async function payoutsAround(height: number): Promise<MinedPayout[]> {
  const tip = await chainHeight();
  if (height > tip) throw new Error("The light server doesn’t have this block yet");
  const { from, to } = rangeAround(height, tip);
  return bridgePayouts(from, to);
}
