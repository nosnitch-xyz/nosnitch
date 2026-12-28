# Contributing

1. **Issue:** every change starts with one. It says what is wrong or missing, and when it is done.
2. **Branch:** `<type>/<issue>-<slug>`, for example `fix/42-late-payout`.
3. **Pull request:** one purpose, and fewer than 400 changed lines if possible. The title follows
   [Conventional Commits](https://www.conventionalcommits.org). The template asks for the reason, the
   change, how to test it, and the risk. Changes to a page need pictures.
4. **Merge:** squash into `main` when all checks pass. Nobody pushes to `main` directly.

A new dependency needs a reason, its license, its state of maintenance, and the alternatives.

## Setup

You need Node.js 24, pnpm, Chrome, and [trufflehog](https://github.com/trufflesecurity/trufflehog).
`pnpm install` also turns on the pre-commit hook, which scans staged changes for secrets.

Before opening a pull request, run `pnpm lint && pnpm typecheck && pnpm test && pnpm e2e`.
