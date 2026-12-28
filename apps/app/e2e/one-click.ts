import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import { base58 } from "@scure/base";

const DAY_MS = 86_400_000;
/** What one zatoshi costs in the smallest unit of USDT, at 804 USDT for one ZEC. */
const ATTO_USDT_PER_ZATOSHI = 804n * 10n ** 10n;

export const USDT = 10n ** 18n;
/** Where cash-outs send their ZEC. */
export const ZEC_DEPOSIT = "t1J4BJYUtRtS3BNhSniWk9UA5qvV1enLR6C";
/** Where the nth payment sends its USDT. */
export const usdtDeposit = (nth: number) =>
  `0x76B4c56085ED136a8744D52bE956396624a730E${String(nth)}`;

/** The fields of a request that this fake reads. It signs all of them. */
interface QuoteRequest {
  dry: boolean;
  amount: string;
  recipient: string;
  refundTo: string;
  destinationAsset: string;
  deadline: string;
}

interface SwapDetails {
  depositedAmount?: string;
  amountOut?: string;
  refundedAmount?: string;
  originChainTxHashes?: { hash: string }[];
  destinationChainTxHashes?: { hash: string }[];
}

// 1Click's key is secret, so a key made here signs the quotes. The page gets its public half.
const { secretKey, publicKey } = ed25519.keygen();
export const TEST_KEY = base58.encode(publicKey);

function sign(fields: Record<string, unknown>): string {
  const text = JSON.stringify(
    fields,
    Object.keys(fields).sort((a, b) => (a < b ? -1 : 1)),
  );
  const message = utf8ToBytes(base58.encode(sha256(utf8ToBytes(text))));
  return `ed25519:${base58.encode(ed25519.sign(message, secretKey))}`;
}

export interface Answer {
  status?: number;
  json: unknown;
}

/** 1Click's API. A test changes the fields while the page runs. */
export class OneClick {
  /** Null while nobody can reach it. */
  answers: "all" | "errors" | null = "all";
  /** Why it refuses to give a deposit address. */
  refusal: string | null = null;
  /** Overrides how much a payment is worth once it gets a deposit address. */
  bindingZatoshi: bigint | null = null;
  readonly previews: QuoteRequest[] = [];
  readonly quotes: QuoteRequest[] = [];
  #status = "PENDING_DEPOSIT";
  #details: SwapDetails = {};

  setStatus(status: string, details: SwapDetails = {}): void {
    this.#status = status;
    this.#details = details;
  }

  /** Returns null if the request does not get through. */
  answer(path: string, body: unknown): Answer | null {
    if (!this.answers) return null;
    if (this.answers === "errors") return { status: 500, json: { message: "Down" } };
    return path === "/v0/quote" ? this.#quote(body as QuoteRequest) : this.#swapStatus();
  }

  #amountOut({ dry, amount, destinationAsset }: QuoteRequest): bigint {
    if (!destinationAsset.includes("zec")) return BigInt(amount) * ATTO_USDT_PER_ZATOSHI;
    const usual = BigInt(amount) / ATTO_USDT_PER_ZATOSHI;
    return dry ? usual : (this.bindingZatoshi ?? usual);
  }

  #quote(request: QuoteRequest): Answer {
    (request.dry ? this.previews : this.quotes).push(request);
    if (this.refusal) return { status: 400, json: { message: this.refusal } };

    const amountOut = this.#amountOut(request);
    const price = {
      amountIn: request.amount,
      amountInFormatted: "1",
      amountInUsd: "20",
      minAmountIn: request.amount,
      amountOut: String(amountOut),
      amountOutFormatted: "1",
      amountOutUsd: "19.7",
      minAmountOut: String((amountOut * 99n) / 100n),
    };
    const isPayment = request.destinationAsset.includes("zec");
    const inactive = new Date(Date.parse(request.deadline) + 3 * DAY_MS).toISOString();
    const deposit = {
      depositAddress: isPayment ? usdtDeposit(this.quotes.length) : ZEC_DEPOSIT,
      deadline: inactive,
      timeWhenInactive: inactive,
      timeEstimate: 150,
      refundFee: "1",
      withdrawFee: "1",
    };
    const quote = request.dry ? price : { ...price, ...deposit };
    // The app asks for a deadline 30 minutes from now. Its clock may be ahead of ours in a test.
    const timestamp = new Date(Date.parse(request.deadline) - 30 * 60_000).toISOString();
    const signature = sign({ ...request, ...quote, timestamp });
    return { status: 201, json: { quote: { timeEstimate: 150, ...quote }, signature, timestamp } };
  }

  #swapStatus(): Answer {
    if (this.#status === "NOT_FOUND") return { status: 404, json: { message: "Not found" } };
    const nothing = {
      depositedAmount: null,
      amountIn: null,
      amountOut: null,
      refundedAmount: "0",
      originChainTxHashes: [],
      destinationChainTxHashes: [],
    };
    return { json: { status: this.#status, swapDetails: { ...nothing, ...this.#details } } };
  }
}
