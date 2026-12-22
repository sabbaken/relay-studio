# Product Relay

- This TypeScript monorepo uses npm workspaces and Turborepo. Install from the root with `npm ci` and keep dependency changes in the root `package-lock.json`.
- `apps/api` serves banners and Studio endpoints, `apps/admin` is Relay Studio, `packages/contracts` defines shared payloads, and `packages/relay` is the published client.
- Run `npm run dev` from the root for API and Studio. Run `npm run check` for workspace type checks and `npm test` to build and run the integration checks in `checks/`.
- Use the nearest `AGENTS.md` for workspace details and the root README for setup and releases.
