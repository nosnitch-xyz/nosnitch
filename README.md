# NoSnitch

See what your swaps say about you. Then get paid without oversharing.

> Early setup. The Snitch Check, invoices, and receipts are not built yet.

## Layout

| Path             | Contents                                                       |
| ---------------- | -------------------------------------------------------------- |
| `apps/app`       | The product: static, React and [Once UI](https://once-ui.com/) |
| `apps/landing`   | The marketing page: static HTML, no JavaScript                 |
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

See [CONTRIBUTING.md](CONTRIBUTING.md) before you open a PR.
