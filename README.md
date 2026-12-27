# Product Relay

Run `npm install --global pnpm@latest-12` to get the current pnpm 12 release before working on the project. Install dependencies with `pnpm install --frozen-lockfile`, then run `pnpm build`, `pnpm seed`, and `pnpm dev`. The API listens on port 30087 by default. `PORT`, `HOST`, and `RELAY_DATA_DIR` configure the listener and data directory. TypeORM runs pending migrations when the API starts. The seed can run again without overwriting existing records.

The demo banner promotes `product-b`. To fetch its Polish copy, request `http://localhost:30087/v1/banners?productId=product-a&locale=pl-PL&format=wide`. The same request with `productId=product-b` returns an empty placement.

```tsx
import { RelayBanner } from '@sabbaken/relay';

<RelayBanner
  productId="product-a"
  source="Product A"
  locale="pl-PL"
  format="wide"
/>
```

Pass the optional `source` prop on web or React Native to label impressions with the product where the banner appears. Relay trims whitespace and limits the label to 64 characters. Studio shows impression counts per label in the **Sources** column. Views without a label still count in the overall totals.

Relay defaults to `https://relay.doublesubs.com`. Pass `apiUrl` to use a different API base URL.

React Web accepts a `className` on the root link. React Native accepts `style` and selects the native entry through the `react-native` export condition. Use `@sabbaken/relay/native` for setups that require an explicit native import. For native development, use an API address reachable from the simulator or device.

Pass `dismissal={{ hours: 1 }}` to `RelayBanner` to show a close button in the banner's upper-right corner. Closing hides that banner for one hour, including after a page reload or app restart. Relay stores the expiration in browser local storage or React Native AsyncStorage and shows the banner again when the time expires. Use a positive number of hours (fractions are supported) and optionally pass a localized `label` for assistive technology. When dismissal is enabled, `className` or `style` applies to the container around the banner and its close button.

Add `onClosePress` to run a callback when the close button is pressed. To open a subscription offer and keep the banner visible, use `mode: 'callback-only'`. This mode works on web and React Native and does not save a dismissal.

```tsx
<RelayBanner
  productId="my-product"
  locale="en"
  format="wide"
  dismissal={{
    mode: 'callback-only',
    label: 'Remove ads with a subscription',
    onClosePress: openSubscriptionOffer,
  }}
/>
```

Pass `userId={account.id}` to `RelayBanner` on web and React Native to count a signed-in user once per banner across devices. Use the same stable string on each device, preferably an opaque internal account ID. Relay hashes the value on the client and sends the resulting ID to the API. Omit `userId` or pass `null` on sign-out to resume tracking under the installation ID.

For anonymous viewers, Relay stores a randomly generated installation ID in browser local storage or React Native AsyncStorage. Native apps should install and link `@react-native-async-storage/async-storage` and `react-native-get-random-values` with their app's package manager and rebuild the native app. Pass the native `visible` prop when a parent container controls viewability, such as a clipped list or an obscured screen. Relay also checks the foreground state and viewport before recording an impression.

`pnpm test` checks the real API against a temporary SQLite database and renders both component entry points with React's test renderer. The native test substitutes host components and records calls to `Linking`.

## Relay Studio

The banner list shows **Impressions** for all recorded views and **Unique impressions** for distinct viewer IDs per banner. For example, 20 views by the same signed-in user count as 20 impressions and one unique impression. Anonymous views count by installation. The migration includes viewers from the rotation history available at upgrade time.

Studio uses `http://localhost:30087` during development and `https://relay.doublesubs.com` in production builds. Set `VITE_RELAY_API_URL` if the API runs at a different address. To sign in locally, set `RELAY_STUDIO_PASSWORD_HASH` in `apps/api/.env` using the format `scrypt:<32 hex salt characters>:<64 hex key characters>` (N=131072, r=8, p=1). Run `pnpm dev`, then enter the original password at `http://localhost:5173`. Studio sessions expire after eight hours or when the API restarts.

Studio saves uploaded PNG, JPEG, WebP and GIF images up to 10 MB in the `media` subdirectory of `RELAY_DATA_DIR`. Keep that directory and the SQLite database on the same persistent volume. Asset URLs serve uploaded files directly to product clients. Saving a draft leaves the public snapshot available until the next publication.

Browsers can reuse uploaded images from their HTTP cache for `RELAY_MEDIA_CACHE_MAX_AGE` seconds (default `2592000`, or 30 days). Set it to `0` to require a server check each time. Replacing an image changes its URL in Studio and in banner responses so browsers fetch the new version.

Set `AI_GATEWAY_API_KEY` on the API server to enable translations. Vercel deployments can use `VERCEL_OIDC_TOKEN`. Set `RELAY_TRANSLATION_MODEL` to override the default Gateway model, `openai/gpt-5.4-mini`. Generate translations saves the draft and replaces its non-source language copy. Select a language to edit and preview its copy or regenerate that language individually. Publish to make the localized copy public.

## Releases

A push to `master` checks the backend version in `apps/api/package.json` and the
client version in `packages/relay/package.json`. Bump the relevant version and
update the workspace lockfile to ship a change.

### Backend

The backend workflow uses the repository's `GITHUB_TOKEN` to publish to
`ghcr.io/<owner>/<repository>-backend:<version>`. It reserves
`backend-v<version>` for the commit, builds and smoke-tests the image, updates
the `latest` tag, and records the versioned image's digest in the GitHub Release.
If publishing was interrupted,
rerun the workflow for the reserved commit. It reuses any image already pushed
for that commit and skips versions with a completed release. Use a new version
for a fix that requires a different commit.

Allow the repository to write its GHCR package. Configure pulls on the host if
the package is private. Deploy one API instance using `apps/api/compose.yaml`.
Compose uses the `latest` tag. Run the same commands below to upgrade to the
most recently published backend image.

From `apps/api`, use `.env.example` as a template for `.env` and fill in
`RELAY_STUDIO_PASSWORD_HASH` and `RELAY_PUBLIC_ORIGIN`. Set `AI_GATEWAY_API_KEY`
to enable translations. Leave `AI_GATEWAY_API_KEY` and `RELAY_TRUSTED_PROXIES`
empty when unused.

```sh
docker compose pull
docker compose up -d --wait
```

Compose creates `apps/api/relay-data/` on first startup and grants the API user
access. This directory holds the SQLite database and uploads. If migrating an
existing deployment, stop the old container and copy the contents of its data
volume into `apps/api/relay-data/` before starting Compose.
Set the host port with `RELAY_API_PORT` in `.env`. The example uses
`127.0.0.1:30087` for a reverse proxy on the host. Serve the API over HTTPS and set
`RELAY_PUBLIC_ORIGIN` to that external HTTPS origin so public banner responses
contain HTTPS image URLs.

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
for GitHub repository `sabbaken/relay-studio` and workflow filename
`publish.yml`, with permission to publish directly. If the package has yet to
be created, a scope owner can bootstrap it from a trusted local machine with
`pnpm install --frozen-lockfile`, `pnpm test`, `pnpm --filter ./packages/relay pack --out relay.tgz`, and
`npm publish ./relay.tgz` with npm login and 2FA. Configure the
trusted publisher in the package settings for subsequent versions. If the GitHub
repository is created under another owner or name, update the npm package
repository URL and trusted publisher settings to match it.

### Relay Studio

Import the GitHub repository in Vercel and set the project root to
`apps/admin` and the production branch to `master`. Enable access to files
outside the root directory so Vercel can install the root lockfile and build
the required workspaces. Set the project Node.js version to 26.x. Set
`VITE_RELAY_API_URL` to override the default API address for a deployment
environment. The Git integration deploys Relay Studio on pushes using
`apps/admin/vercel.json`. [Vercel monorepo settings](https://vercel.com/docs/monorepos).
