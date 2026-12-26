import { addressTransactions, blockTime, latestHeight } from "./light-server.ts";
import { type Payout, readPayouts } from "./payout.ts";

export interface MinedPayout extends Payout {
  height: number;
  /** Seconds since 1970, estimated from nearby blocks. */
  time: number;
}

/** The `change_address` in the configuration of the NEAR contract `zcash-connector.bridge.near`. */
const BRIDGE_ADDRESS = "t1KfwsnwJeNRVjQGBDZhwKskpQbih2qx5Ua";
/** The block of the first shielded payout from this address, on 1 September 2026. */
export const FIRST_PAYOUT_HEIGHT = 3_467_876;
const SERVERS = ["https://zcashwebrpc.deltarpc.com", "https://zjs.zec.rocks/mainnet"];
const BLOCKS_PER_REQUEST = 250;
const PARALLEL_REQUESTS = 4;

async function fromAnyServer<T>(request: (server: string) => Promise<T>): Promise<T> {
  const errors: unknown[] = [];
  for (const server of SERVERS) {
    try {
      return await request(server);
    } catch (error) {
      errors.push(error);
    }
  }
  throw new AggregateError(errors, "No Zcash light server gave a complete answer");
}

async function payoutsInRange(from: number, to: number): Promise<MinedPayout[]> {
  const [transactions, firstTime, lastTime] = await fromAnyServer((server) =>
    Promise.all([
      addressTransactions(server, BRIDGE_ADDRESS, from, to),
      blockTime(server, from),
      blockTime(server, to),
    ]),
  );
  const secondsPerBlock = (lastTime - firstTime) / Math.max(to - from, 1);
  return transactions.flatMap(({ height, data }) => {
    const time = Math.round(firstTime + (height - from) * secondsPerBlock);
    return readPayouts(data).map((payout) => ({ ...payout, height, time }));
  });
}

/**
 * Returns the height of the newest Zcash block. The highest answer counts, because a server that is
 * stuck would hide the payouts after its last block.
 */
export async function chainHeight(): Promise<number> {
  const answers = await Promise.allSettled(SERVERS.map(latestHeight));
  const heights = answers.flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []));
  if (heights.length === 0) throw new Error("No Zcash light server gave its height");
  return Math.max(...heights);
}

/** Returns every readable bridge payout between two heights, both included, oldest first. */
export async function bridgePayouts(from: number, to: number): Promise<MinedPayout[]> {
  const payouts: MinedPayout[] = [];
  const step = BLOCKS_PER_REQUEST * PARALLEL_REQUESTS;
  for (let start = from; start <= to; start += step) {
    const starts = Array.from(
      { length: PARALLEL_REQUESTS },
      (_, i) => start + i * BLOCKS_PER_REQUEST,
    ).filter((first) => first <= to);
    const parts = await Promise.all(
      starts.map((first) => payoutsInRange(first, Math.min(first + BLOCKS_PER_REQUEST - 1, to))),
    );
    payouts.push(...parts.flat());
  }
  return payouts.sort((a, b) => a.height - b.height);
}
