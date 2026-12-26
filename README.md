# NoSnitch

See what your swaps say about you. Then get paid without oversharing.

> Early setup. The Snitch Check, invoices, and receipts are not built yet.

## Layout

| Path             | Contents                                   |
| ---------------- | ------------------------------------------ |
| `apps/web`       | The web app: static, Vite and React        |
| `packages/zcash` | Zcash logic with no UI, shared by the apps |

## Develop

Needs Node.js 24 and pnpm.

```sh
pnpm install
pnpm dev        # http://localhost:5173
pnpm lint
pnpm typecheck
pnpm test
pnpm build      # output in apps/web/dist
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before you open a PR.
