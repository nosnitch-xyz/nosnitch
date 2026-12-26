# NoSnitch

See what your swaps say about you. Then get paid without oversharing.

[nosnitch.xyz](https://nosnitch.xyz) · [@nosnitchxyz](https://x.com/nosnitchxyz)

> Snitch Check is live. Invoices, receipts, and cash-outs are built, and open after a test with
> real money.

## Snitch Check

When you swap into shielded ZEC on NEAR Intents, a bridge pays you out. It encrypts each payout with
an all-zero outgoing viewing key, so anyone can read the amount and the address. Snitch Check shows
which payouts to your address are public.

Your address stays in the browser. The page downloads one file with every past payout, adds the
newest blocks from a public Zcash light server, and compares them on your device.

## Layout

| Path             | Contents                                                       |
| ---------------- | -------------------------------------------------------------- |
| `apps/app`       | The product: static, React and [Once UI](https://once-ui.com/) |
| `apps/landing`   | The marketing page: static HTML, no JavaScript                 |
| `apps/history`   | A job that collects past bridge payouts into one file          |
| `packages/zcash` | Zcash logic with no UI, shared by the apps                     |

## Develop

Needs Node.js 24 and pnpm.

```sh
pnpm install
pnpm dev        # both sites; the terminal prints their URLs
pnpm lint
pnpm typecheck
pnpm test
pnpm build      # output in apps/*/dist
```

Snitch Check needs the payout history. The first run reads every payout since September 2026, which
takes a few minutes. Later runs only add new blocks.

```sh
pnpm history    # writes apps/app/public/history.bin
```

To run everything as in production, with the security headers and the hourly job, you only need Docker:

```sh
docker compose up --build
```

The landing page is at <http://localhost:4190> and the app at <http://app.localhost:4190>. The payout
history appears after the job's first run.

## Deploy

Coolify deploys every merge to `main`. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) explains the setup.

## More

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together, who sees what, and why.
See [CONTRIBUTING.md](CONTRIBUTING.md) before you open a PR.
