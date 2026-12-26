import { type Provider, readContract } from "./provider.ts";

const CHAINALYSIS_ORACLE = "0x40C57923924B5c5c5455c48D93317139ADDaC8fb";
const IS_SANCTIONED = "0xdf592f7d";

/**
 * Asks whether an address is on the list that Chainalysis keeps on BNB Chain. Throws without a clear
 * answer, and then no payment may start. The question goes through the user's own wallet, so no other
 * server learns the address from us.
 */
export async function isSanctioned(provider: Provider, address: string): Promise<boolean> {
  const answer = await readContract(provider, CHAINALYSIS_ORACLE, IS_SANCTIONED, address);
  if (answer > 1n) throw new Error("The sanctions list gave an unclear answer");
  return answer === 1n;
}
