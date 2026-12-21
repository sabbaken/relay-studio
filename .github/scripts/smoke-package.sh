#!/usr/bin/env bash
set -euo pipefail

package_name="$(node -p "require('./packages/relay/package.json').name")"
directory="$(mktemp -d)"
trap 'rm -rf "$directory"' EXIT
tarball="$(npm pack --workspace packages/relay --pack-destination "$directory" --silent)"
cd "$directory"
npm install --ignore-scripts --no-audit --no-fund "./$tarball"
node -e 'if (typeof require(process.argv[1]).RelayBanner !== "function") process.exitCode = 1' "$package_name"
node --conditions=react-native -e '
  const name = process.argv[1];
  if (!require.resolve(name).endsWith("/index.native.js") ||
      require.resolve(name) !== require.resolve(name + "/native")) process.exitCode = 1;
' "$package_name"
