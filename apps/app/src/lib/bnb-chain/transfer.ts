import { isAddress, isHash, isRecord, isSameHex, parseQuantity, parseWord } from "./abi.ts";
import { askServer, PUBLIC_SERVERS } from "./public-rpc.ts";
import { TRANSFER, type Transfer, transferData, USDT } from "./usdt.ts";

const TRANSFER_EVENT = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const SUCCESS = 1n;
const FAILURE = 0n;

type Outcome =
  | { status: "failed" }
  /** The transaction succeeded, but sent no USDT to this address. */
  | { status: "unrelated" }
  | ({ status: "succeeded" } & Transfer);

interface Block {
  blockHash: string;
  block: number;
  /** Seconds since 1970. */
  time: number;
}

export type TransferLookup =
  { status: "not-found" } | { status: "not-mined" } | (Outcome & Omit<Block, "blockHash">);

const wordToAddress = (word: unknown) => `0x${parseWord(word).toString(16).padStart(40, "0")}`;

function toTransfer(log: unknown): Transfer | null {
  if (!isRecord(log) || !Array.isArray(log.topics)) throw new Error("Not a log entry");
  const [event, from, to] = log.topics as unknown[];
  if (!isSameHex(log.address, USDT) || !isSameHex(event, TRANSFER_EVENT)) return null;
  return { from: wordToAddress(from), to: wordToAddress(to), amount: parseWord(log.data) };
}

/** Reads from a receipt what a transaction did for one address. */
export function transferOutcome(receipt: unknown, hash: string, to: string): Outcome {
  if (!isRecord(receipt) || !isSameHex(receipt.transactionHash, hash))
    throw new Error("Not the receipt of this transaction");
  const status = parseQuantity(receipt.status);
  if (status === FAILURE) return { status: "failed" };
  if (status !== SUCCESS || !Array.isArray(receipt.logs)) throw new Error("Not a full receipt");
  // Anyone can log a transfer of zero in someone else's name, so those do not count.
  const transfer = receipt.logs
    .map(toTransfer)
    .find((candidate) => candidate?.to === to && candidate.amount > 0n);
  return transfer ? { status: "succeeded", ...transfer } : { status: "unrelated" };
}

interface Mined extends Block {
  /** Set when the transaction calls the USDT contract itself, as our payments do. */
  directTransfer: { from: unknown; data: string } | null;
}

async function findTransaction(
  server: string,
  hash: string,
): Promise<Mined | "not-found" | "not-mined"> {
  const transaction = await askServer(server, "eth_getTransactionByHash", [hash]);
  if (transaction === null) return "not-found";
  if (!isRecord(transaction) || !isSameHex(transaction.hash, hash))
    throw new Error("Not this transaction");
  const { blockHash, from, to, input } = transaction;
  if (blockHash === null) return "not-mined";

  const block = await askServer(server, "eth_getBlockByHash", [blockHash, false]);
  if (!isHash(blockHash) || !isRecord(block) || block.hash !== blockHash)
    throw new Error("Not the block of this transaction");
  const isDirect = isSameHex(to, USDT) && typeof input === "string" && input.startsWith(TRANSFER);
  return {
    blockHash,
    block: Number(parseQuantity(block.number)),
    time: Number(parseQuantity(block.timestamp)),
    directTransfer: isDirect ? { from, data: input } : null,
  };
}

async function findOutcome(server: string, hash: string, to: string, blockHash: string) {
  const receipt = await askServer(server, "eth_getTransactionReceipt", [hash]);
  if (!isRecord(receipt) || receipt.blockHash !== blockHash) throw new Error("Not this block");
  return transferOutcome(receipt, hash, to);
}

async function askBothServers<T>(ask: (server: string) => Promise<T>): Promise<T[]> {
  const answers = await Promise.allSettled(PUBLIC_SERVERS.map(ask));
  return answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
}

function requireAgreement<T>(answers: T[], needed: number): T {
  const texts = answers.map((answer) =>
    JSON.stringify(answer, (_key, value: unknown) =>
      typeof value === "bigint" ? value.toString() : value,
    ),
  );
  const [first] = answers;
  if (first === undefined || answers.length < needed || new Set(texts).size > 1)
    throw new Error("BNB Chain could not confirm this transaction. Try again in a minute.");
  return first;
}

/**
 * Finds what a transaction paid to one address, without a wallet. No public server is trusted alone:
 * both must report the same block, time, and direct call. After an hour or two only one of them still
 * has the receipt, so whether an old transaction succeeded rests on that server.
 */
export async function readTransfer(hash: string, to: string): Promise<TransferLookup> {
  if (!isHash(hash) || !isAddress(to)) throw new Error("Not a transaction hash and an address");
  const id = hash.toLowerCase();
  const recipient = to.toLowerCase();

  const found = await askBothServers((server) => findTransaction(server, id));
  if (found.includes("not-mined")) return { status: "not-mined" };
  // A server may refuse to answer for a transaction it does not know.
  const mined = requireAgreement(found, found.includes("not-found") ? 1 : PUBLIC_SERVERS.length);
  if (typeof mined === "string") return { status: mined };

  const { blockHash, block, time, directTransfer } = mined;
  const outcome = requireAgreement(
    await askBothServers((server) => findOutcome(server, id, recipient, blockHash)),
    1,
  );
  if (outcome.status === "succeeded" && directTransfer !== null) {
    const data = transferData(outcome.to, outcome.amount);
    requireAgreement([directTransfer, { from: outcome.from, data }], 2);
  }
  return { ...outcome, block, time };
}
