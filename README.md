# NoSnitch

See what your swaps say about you. Then get paid without oversharing.

[nosnitch.xyz](https://nosnitch.xyz) · [Open the app](https://app.nosnitch.xyz) ·
[@nosnitchxyz](https://x.com/nosnitchxyz)

![Snitch Check: the latest public payouts, with the addresses covered, and a chart of all of them](docs/images/snitch-check.png)

## The problem

People swap into shielded ZEC on NEAR Intents to keep their money private. The bridge that pays them
out encrypts a copy of each payout with a key of 64 zeros. Everyone has that key, so anyone can read
the amount and the address.

From 1 September to 28 December 2026, that exposed **44,766 payouts** worth **306,715 ZEC**. About
10,000 of them went to an address that was paid more than once, so anyone can add them up. Zcash itself
is not broken. The leak is in how the bridge pays out.

We aren't the first to write about this key. [Zakura](https://zakura.com/engineering/quantum-unlinkability/)
proposes to use it to help wallets find their payouts again, and a one-time key for each swap to keep
swaps apart. NoSnitch shows people what the bridge says about them today.

## What NoSnitch does

| Tool             | What it does                                                                                                                                      | Status     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **Snitch Check** | Shows which payouts to your Zcash address, or to your whole wallet, are public                                                                    | Live       |
| **Invoice**      | Makes a payment link. The client pays USDT on BNB Chain, and you receive shielded ZEC at a new address, which NoirWallet users get with one click | In testing |
| **Receipt**      | Proves a payment with a link. The reader's browser checks 1Click's signature, BNB Chain, and Zcash                                                | In testing |
| **Cash-out**     | Turns shielded ZEC into USDT on BNB Chain, from NoirWallet or any Zcash wallet                                                                    | In testing |

"In testing" means built and online, but not used with real money yet.

Checking a whole wallet and making addresses need a viewing key, which can see payments but not spend. It
stays in the open page, and [has its own rules](docs/ARCHITECTURE.md#snitch-check).

There is no account, no database, and no smart contract. Invoices and receipts live in their links, and
no address or amount reaches our server. [Who sees what](docs/ARCHITECTURE.md#who-sees-what) lists what
still becomes public.

![A new invoice, with the paper the client sees and the yellow copy that anyone can read](docs/images/invoice.png)

## Why ZEC and BNB Chain

- **For ZEC:** a freelancer can earn shielded ZEC from a client who has never heard of Zcash. The client
  only needs USDT and a wallet.
- **For BNB Chain:** its USDT becomes a way to pay people who want privacy, with a plain transfer that
  works in every wallet. The cash-out brings the money back to BNB Chain.

## Integrations

| Service                                                 | Used for                                                                                               | Code                                                    |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| BNB Chain                                               | Connect a wallet, send USDT, screen the payer, and confirm the transfer                                | [`lib/bnb-chain`](apps/app/src/lib/bnb-chain)           |
| [NoirWallet](https://zknoir.com)                        | Check a whole wallet, make a new address for every invoice, and pay a cash-out from a shielded balance | [`lib/noir-wallet.ts`](apps/app/src/lib/noir-wallet.ts) |
| [1Click by NEAR Intents](https://docs.near-intents.org) | Quotes, whose signature the browser checks, and the state of a swap                                    | [`lib/one-click`](apps/app/src/lib/one-click)           |
| Zcash light servers                                     | Read bridge payouts and verify each one against its note commitment                                    | [`packages/zcash`](packages/zcash/src)                  |

None of them needs an API key.

## Check the leak yourself

[`payout.ts`](packages/zcash/src/payout.ts) opens a payout with 32 zero bytes. This command does it for
every payout since September 2026 and counts them. The first run takes 5 to 20 minutes.

```sh
pnpm install
pnpm history
pnpm --filter @nosnitch/history snapshot
```

## Run it

You need Node.js 24 and pnpm.

```sh
pnpm install
pnpm history    # past payouts for Snitch Check; later runs only add new blocks
pnpm dev        # both sites; the terminal prints their URLs
```

To run everything as in production, with the security headers and the hourly job, you only need Docker:

```sh
docker compose up --build
```

The landing page is then at <http://localhost:4190> and the app at <http://app.localhost:4190>. The
payout history appears after the job's first run.

Invoices, payments, and cash-outs use the real networks, because 1Click has no test network. The pages
are `/invoice` and `/cash-out`.

## Code

| Path             | Contents                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------ |
| `apps/app`       | The product: static, React and [Once UI](https://once-ui.com/)                                         |
| `apps/landing`   | The marketing page: static HTML, no JavaScript                                                         |
| `apps/history`   | A job that collects past bridge payouts into one file                                                  |
| `packages/zcash` | Zcash logic with no UI, also [on npm](https://www.npmjs.com/package/@nosnitch/zcash) for other wallets |

Before a pull request, run `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e`.

`pnpm e2e` opens the real build in Chrome and pays invoices with a made-up wallet, 1Click, BNB Chain, and
Zcash. It covers what must not go wrong with money: closed tabs, two tabs at once, declined and replaced
transfers, refunds, late quotes, and services that stop answering. It sends no real money and needs no
internet.

## More

- [Architecture](docs/ARCHITECTURE.md): how the parts fit together, who sees what, and why
- [Deployment](docs/DEPLOYMENT.md): how to install, run, and check the server
- [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md)

NoSnitch isn't affiliated with Zcash, NEAR, or BNB Chain. [MIT License](LICENSE).
