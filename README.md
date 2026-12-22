# Product Relay

Install with `npm ci`, then run `npm run build`, `npm run seed`, and `npm run dev`. The API listens on port 3000 by default. `PORT`, `HOST`, and `RELAY_DATA_DIR` configure the listener and data directory. TypeORM runs pending migrations when the API starts. The seed can run again without overwriting existing records.

The demo banner promotes `product-b`. To fetch its Polish copy, request `http://localhost:3000/v1/banners?productId=product-a&locale=pl-PL&format=wide`. The same request with `productId=product-b` returns an empty placement.

```tsx
import { RelayBanner } from '@sabbaken/relay';

<RelayBanner
  apiUrl="https://relay.example.com"
  productId="product-a"
  locale="pl-PL"
  format="wide"
/>
```

React Web accepts a `className` on the root link. React Native accepts `style` and selects the native entry through the `react-native` export condition. Use `@sabbaken/relay/native` for setups that require an explicit native import. For native development, use an API address reachable from the simulator or device.

Relay stores a randomly generated installation ID in browser local storage or React Native AsyncStorage. Native apps should install and link `@react-native-async-storage/async-storage` and `react-native-get-random-values` with their app's package manager and rebuild the native app. Pass the native `visible` prop when a parent container controls viewability, such as a clipped list or an obscured screen. Relay also checks the foreground state and viewport before recording an impression.

`npm test` checks the real API against a temporary SQLite database and renders both component entry points with React's test renderer. The native test substitutes host components and records calls to `Linking`.

## Relay Studio

Set `RELAY_STUDIO_PASSWORD_HASH` in `apps/api/.env` using the format `scrypt:<32 hex salt characters>:<64 hex key characters>` (N=131072, r=8, p=1). Run `npm run dev`, then enter the original password at `http://localhost:5173`. Studio sessions expire after eight hours or when the API restarts. Set `VITE_RELAY_API_URL` when Studio and the API run on different addresses.

Studio saves uploaded PNG, JPEG, WebP and GIF images up to 10 MB in the `media` subdirectory of `RELAY_DATA_DIR`. Keep that directory and the SQLite database on the same persistent volume. Asset URLs serve uploaded files directly to product clients. Saving a draft leaves the public snapshot available until the next publication.

Set `AI_GATEWAY_API_KEY` on the API server to enable translations. Vercel deployments can use `VERCEL_OIDC_TOKEN`. Set `RELAY_TRANSLATION_MODEL` to override the default Gateway model, `openai/gpt-5.4-mini`. Generate translations saves the draft and replaces its non-source language copy. Select a language to edit and preview its copy or regenerate that language individually. Publish to make the localized copy public.

## Releases

A push to `master` checks the backend version in `apps/api/package.json` and the
client version in `packages/relay/package.json`. Bump the relevant version and
update the workspace lockfile to ship a change.

### Backend

The backend workflow uses the repository's `GITHUB_TOKEN` to publish to
`ghcr.io/<owner>/<repository>-backend:<version>`. It reserves
`backend-v<version>` for the commit, builds and smoke-tests the image, and
records the registry digest in the GitHub Release. If publishing was interrupted,
rerun the workflow for the reserved commit. It reuses any image already pushed
for that commit and skips versions with a completed release. Use a new version
for a fix that requires a different commit.

Allow the repository to write its GHCR package. Configure pulls on the host if
the package is private. Deploy one instance with a named volume for SQLite and
media uploads. Use the digest from the GitHub Release in production.

```sh
docker volume create relay-data
docker run -d --name relay-api --restart unless-stopped \
  --env-file .env --mount source=relay-data,target=/data \
  -p 127.0.0.1:3000:3000 ghcr.io/sabbaken/product-relay-backend:0.1.0
```

Provide `RELAY_STUDIO_PASSWORD_HASH` and `AI_GATEWAY_API_KEY` in the API environment.
Serve the API over HTTPS and set `RELAY_PUBLIC_ORIGIN` to its external HTTPS
origin so public banner responses contain HTTPS image URLs. When replacing the
container, mount the same volume at `/data`.

The API limits each IP to 120 requests per minute per route. Studio sign-in
allows five requests per 15 minutes per IP, including successful sign-ins.
Behind a reverse proxy, set `RELAY_TRUSTED_PROXIES` to the comma-separated IP
addresses or CIDR ranges of the trusted proxies as seen by the API, and
configure them to set or append the client address in `X-Forwarded-For`.
Without this setting, the API counts requests by the direct connection's IP.

### Client package

The npm workflow publishes `@sabbaken/relay`, which includes both platform
entries and the shared contract code used by the client. A registry lookup
skips versions that are already published.

Configure the [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/)
for GitHub repository `sabbaken/product-relay` and workflow filename
`publish.yml`, with permission to publish directly. If the package has yet to
be created, a scope owner can bootstrap it from a trusted local machine with
`npm ci`, `npm test`, `npm pack --dry-run --workspace packages/relay`, and
`npm publish --workspace packages/relay` with npm login and 2FA. Configure the
trusted publisher in the package settings for subsequent versions. If the GitHub
repository is created under another owner or name, update the npm package
repository URL and trusted publisher settings to match it.

### Relay Studio

Import the GitHub repository in Vercel and set the project root to
`apps/admin` and the production branch to `master`. Enable access to files
outside the root directory so Vercel can install the root lockfile and build
the required workspaces. Set the project Node.js version to 24.x and
`VITE_RELAY_API_URL` to the public HTTPS address of the API in each deployment
environment. The Git integration deploys Relay Studio on pushes using
`apps/admin/vercel.json`. [Vercel monorepo settings](https://vercel.com/docs/monorepos).
