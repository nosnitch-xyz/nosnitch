#!/bin/sh
# Installs the packed package in an empty project, and runs the examples of its README there.
set -eu
cd "$(dirname "$0")"
project=$(mktemp -d)
trap 'rm -rf "$project"' EXIT

pnpm pack --out "$project/package.tgz" >/dev/null
awk -v folder="$project" '/^```ts/ { file = folder "/example" ++n ".ts"; next } /^```/ { file = "" }
  file { print >file }' README.md
tsc=$PWD/../../node_modules/.bin/tsc
cd "$project"
echo '{ "type": "module" }' >package.json
npm install --ignore-scripts --silent --no-audit --no-fund ./package.tgz
"$tsc" --strict --module nodenext --target es2023 --lib es2023,dom example*.ts
for example in example*.js; do node "$example"; done
