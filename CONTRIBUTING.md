# Contributing

This repo follows the [team rules](https://github.com/resnitch/rules): every change starts with an
issue, lives on a `<type>/<issue>-<slug>` branch, and lands on `main` through a squash-merged PR.

GitHub cannot enforce the ruleset for `main` while this repo is private on the Free plan. Until it is
public, do not push to `main` even though GitHub lets you.

## Setup

You need Node.js 24, pnpm, and [trufflehog](https://github.com/trufflesecurity/trufflehog).
`pnpm install` also turns on the pre-commit hook, which scans staged changes for secrets.

Before opening a PR, run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
