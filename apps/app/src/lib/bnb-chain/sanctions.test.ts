import assert from "node:assert/strict";
import { test } from "node:test";
import { uintWord } from "./abi.ts";
import { fakeProvider } from "./fake-provider.ts";
import { isSanctioned } from "./sanctions.ts";

/** Lazarus Group, on the OFAC list since 14 April 2022. */
const LAZARUS = "0x098B716B8Aaf21512996dC57EB0615e2383E2f96";

const ask = (answer: () => unknown, chainId = "0x38") =>
  isSanctioned(fakeProvider({ eth_call: answer, eth_chainId: () => chainId }), LAZARUS);

test("asks the oracle about the address", async () => {
  const provider = fakeProvider({
    eth_call: (call, block) => {
      assert.equal(block, "latest");
      assert.deepEqual(call, {
        to: "0x40C57923924B5c5c5455c48D93317139ADDaC8fb",
        data: "0xdf592f7d000000000000000000000000098b716b8aaf21512996dc57eb0615e2383e2f96",
      });
      return `0x${uintWord(1n)}`;
    },
  });
  assert.equal(await isSanctioned(provider, LAZARUS), true);
});

test("only a 32-byte zero means that an address is not sanctioned", async () => {
  assert.equal(await ask(() => `0x${uintWord(0n)}`), false);
  const unclear = ["0x", "0x0", "0x00", null, undefined, false, 0, `0x${uintWord(2n)}`];
  for (const answer of [...unclear, `0x${uintWord(0n)}00`, uintWord(0n)])
    await assert.rejects(ask(() => answer));
  await assert.rejects(
    ask(() => `0x${uintWord(0n)}`, "0x1"),
    { problem: "wrong-chain" },
  );
});
