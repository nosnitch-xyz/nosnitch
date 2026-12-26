import { isRecord } from "./abi.ts";

/** Asks BNB Chain, through a wallet or through a public server. */
export type Read = (method: string, params: unknown[]) => Promise<unknown>;

const BNB_CHAIN_SERVER = "https://bsc-dataseed.bnbchain.org";
const PUBLICNODE_SERVER = "https://bsc-rpc.publicnode.com";
export const PUBLIC_SERVERS = [BNB_CHAIN_SERVER, PUBLICNODE_SERVER];

const TIMEOUT_MS = 10_000;

export async function askServer(
  server: string,
  method: string,
  params: unknown[],
): Promise<unknown> {
  const response = await fetch(server, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`${server} answered with HTTP ${String(response.status)}`);
  const answer: unknown = await response.json();
  if (!isRecord(answer) || answer.result === undefined)
    throw new Error(`${server} could not answer ${method}`);
  return answer.result;
}

/** Reads without a wallet. The server learns the visitor's IP address and the question. */
export const publicRead: Read = (method, params) =>
  askServer(BNB_CHAIN_SERVER, method, params).catch(() =>
    askServer(PUBLICNODE_SERVER, method, params),
  );
