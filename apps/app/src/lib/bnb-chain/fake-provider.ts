import { EventEmitter } from "node:events";

type Answer = (...params: unknown[]) => unknown;

export const ACCOUNT = "0x40207fdaa6015a765e5be0a7571823f11173eed5";

/** An EIP-1193 wallet for tests. It answers with the given functions and records what was asked. */
export function fakeProvider(answers: Record<string, Answer>) {
  const calls: string[] = [];
  const all: Record<string, Answer> = {
    eth_chainId: () => "0x38",
    eth_accounts: () => [ACCOUNT],
    eth_requestAccounts: () => [ACCOUNT],
    ...answers,
  };
  const request = ({ method, params = [] }: { method: string; params?: unknown[] }) => {
    calls.push(method);
    return new Promise((resolve) => {
      const answer = all[method];
      if (!answer) throw new Error(`The test has no answer for ${method}`);
      resolve(answer(...params));
    });
  };
  return Object.assign(new EventEmitter(), { request, calls });
}

export function fail(code: number, data?: unknown): Answer {
  return () => {
    throw Object.assign(new Error("Wallet error"), { code, data });
  };
}
