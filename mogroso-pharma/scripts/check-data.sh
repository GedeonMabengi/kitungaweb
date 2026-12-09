#!/usr/bin/env sh
# Compile le projet en CommonJS puis exécute scripts/check-data.js sur node:sqlite (Node 22.5+).
set -e
cd "$(dirname "$0")/.."
rm -rf .check-build
node node_modules/typescript/bin/tsc -p . --noEmit false --outDir .check-build --module commonjs \
  --moduleResolution node --ignoreDeprecations 6.0 --customConditions null --jsx react-jsx \
  --resolveJsonModule --esModuleInterop --skipLibCheck >/dev/null || true
mkdir -p .check-build/src/i18n/locales && cp src/i18n/locales/*.json .check-build/src/i18n/locales/
NODE_PATH="$PWD/node_modules" node --no-warnings scripts/check-data.js .check-build
