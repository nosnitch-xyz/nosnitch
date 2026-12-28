# @nosnitch/zcash

Finds shielded Zcash payouts that anyone can read. It is the code behind the Snitch Check of
[NoSnitch](https://nosnitch.xyz), and works in browsers and in Node.js.

Shielded ZEC normally hides the amount and the receiver. But whoever sends it chooses who can read the
payment later, with an outgoing viewing key. The bridge that pays out swaps on NEAR Intents uses a key of
32 zero bytes, which everyone knows. The person who gets the ZEC can't see that in their wallet.

A wallet can warn them. This package tells it when.

```sh
npm install @nosnitch/zcash
```

## Check a transaction

This needs no server. Pass any raw transaction, as a light server returns it. It works for every sender
that uses the key of zeros, not only for the bridge.

```ts
import { orchardAddress, readPayouts } from "@nosnitch/zcash";

export function whatAnyoneCanRead(transaction: Uint8Array): string[] {
  return readPayouts(transaction).map(
    ({ receiver, zatoshi }) => `${zatoshi} zatoshi to ${orchardAddress(receiver)}`,
  );
}
```

An empty list means that this key opens nothing. Each payout is checked against its note commitment, so a
sender can't make up an amount or a receiver. The function throws if it doesn't know the format of the
transaction. Don't show that as "private".

## Check an address

NoSnitch collects all payouts of the bridge since September 2026 in one file, and adds new ones every
hour. Everyone gets the same file, so nobody learns which address you look for. It has hashes of the
receivers instead of their addresses.

```ts
import { findPayouts, type HistoryPayout, parseAddress } from "@nosnitch/zcash";

export async function pastPayouts(text: string): Promise<HistoryPayout[] | null> {
  const address = parseAddress(text);
  if (address?.kind !== "shielded" || !address.orchard) return null; // can't be checked
  const response = await fetch("https://app.nosnitch.xyz/history.bin");
  if (!response.ok) throw new Error("The past payouts are not available");
  return findPayouts(new Uint8Array(await response.arrayBuffer()), address.orchard);
}
```

Many wallets make a new address for each payment. Check all of them.

## Add the newest payouts

The file can be an hour old. This reads the blocks after it from public light servers. It asks for all
payouts of the bridge, so the servers don't learn an address either.

```ts
import { bridgePayouts, chainHeight, type History, historyRange } from "@nosnitch/zcash";

export async function newerThan(history: History) {
  return bridgePayouts(historyRange(history).to + 1, await chainHeight());
}
```

## Limits

- It reads Orchard and Ironwood outputs. The bridge doesn't pay out to Sapling.
- It knows mainnet only.
- Nobody outside the project has audited it. It only reads public data and never needs a private key.

[MIT License](https://github.com/nosnitch-xyz/nosnitch/blob/main/LICENSE)
