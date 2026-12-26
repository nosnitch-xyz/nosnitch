const API = "https://1click.chaindefuser.com/v0";
const TIMEOUT_MS = 20_000;

/** What went wrong, as far as the page has to say something different. */
export type Problem =
  | "amount-too-low"
  | "recipient-refused"
  | "refund-address-refused"
  | "no-liquidity"
  | "rate-limited"
  | "unreachable"
  | "unverified"
  | "unexpected";

/** `message` is 1Click's raw answer with its request ID: for support, not for the page. */
export class OneClickError extends Error {
  override name = "OneClickError";
  readonly problem: Problem;
  /** The smallest amount that 1Click takes right now, if its answer names one. */
  readonly minimum: bigint | null;

  constructor(problem: Problem, answer: string) {
    super(answer);
    this.problem = problem;
    const minimum = /try at least (\d+)/.exec(answer)?.[1];
    this.minimum = minimum === undefined ? null : BigInt(minimum);
  }
}

const REFUSALS: [RegExp, Problem][] = [
  [/"message":"(?:Amount is too low|Temporary swap limits)/, "amount-too-low"],
  [/"message":"recipient\b/, "recipient-refused"],
  [/"message":"refundTo\b/, "refund-address-refused"],
  [/"message":"No liquidity/, "no-liquidity"],
];

function problemOf(status: number, answer: string): Problem {
  if (status === 429) return "rate-limited";
  if (status >= 500) return "unreachable";
  return REFUSALS.find(([pattern]) => pattern.test(answer))?.[1] ?? "unexpected";
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Reads an amount in the smallest unit of its token. */
export function toUnits(value: unknown): bigint {
  if (typeof value !== "string" || !/^\d+$/.test(value))
    throw new OneClickError("unexpected", `Not an amount: ${JSON.stringify(value)}`);
  return BigInt(value);
}

/** Calls 1Click. Returns null for "not found", and throws a OneClickError for any other refusal. */
export async function callOneClick(
  path: string,
  body?: Record<string, unknown>,
): Promise<Record<string, unknown> | null> {
  const post = body && {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
  let status: number;
  let text: string;
  try {
    const response = await fetch(`${API}/${path}`, {
      ...post,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    throw new OneClickError("unreachable", String(error));
  }
  if (status === 404) return null;
  if (status >= 400) throw new OneClickError(problemOf(status, text), text);
  try {
    const answer: unknown = JSON.parse(text);
    if (isRecord(answer)) return answer;
  } catch {
    // Not JSON, for example the login page of a public Wi-Fi.
  }
  throw new OneClickError("unexpected", text);
}
