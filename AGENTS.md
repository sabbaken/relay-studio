# Product Relay

- This TypeScript monorepo uses pnpm workspaces and Turborepo. Install from the root with `pnpm install --frozen-lockfile` and keep dependency changes in the root `pnpm-lock.yaml`.
- `apps/api` serves banners and Studio endpoints, `apps/admin` is Relay Studio, `packages/contracts` defines shared payloads, and `packages/relay` is the published client.
- Run `pnpm dev` from the root for API and Studio. Run `pnpm check` for workspace type checks and `pnpm test` to build and run the integration checks in `checks/`.
- Use the nearest `AGENTS.md` for workspace details and the root README for setup and releases.
