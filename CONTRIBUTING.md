# Contributing

This repo follows the [team rules](https://github.com/resnitch/rules): every change starts with an
issue, lives on a `<type>/<issue>-<slug>` branch, and lands on `main` through a squash-merged PR.

What differs here, because the repo belongs to a personal account:

- `CODEOWNERS` names a person, not a team.
- GitHub issue types do not exist, so the issue templates do not set one.

## Setup

You need Node.js 24, pnpm, and [trufflehog](https://github.com/trufflesecurity/trufflehog).
`pnpm install` also turns on the pre-commit hook, which scans staged changes for secrets.

Before opening a PR, run `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
