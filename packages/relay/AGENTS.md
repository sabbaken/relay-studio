# Relay client

- `@sabbaken/relay` ships web (`src/index.tsx`) and React Native (`src/index.native.tsx`) entries. Keep platform-specific rendering in those entries and reuse `src/use-banner.ts` for shared delivery logic.
- Verify both entries with root `pnpm test` when changing rendering, tracking, or public props.
- The package bundles the contract code it uses. Check export and packaging changes with `pnpm --filter ./packages/relay pack --dry-run` after building.
