#!/bin/sh
# Installs the packed package in an empty project, and runs the examples of its README there.
set -eu
cd "$(dirname "$0")"
project=$(mktemp -d)
trap 'rm -rf "$project"' EXIT

pnpm pack --out "$project/package.tgz" >/dev/null
awk '/^```ts/ { inside = 1; next } /^```/ { inside = 0 } inside' README.md >"$project/examples.ts"
tsc=$PWD/../../node_modules/.bin/tsc
cd "$project"
echo '{ "type": "module" }' >package.json
npm install --ignore-scripts --silent --no-audit --no-fund ./package.tgz
"$tsc" --strict --module nodenext --target es2023 --lib es2023,dom examples.ts
node examples.js
