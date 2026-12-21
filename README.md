# Product Relay

Install with `npm ci`, then run `npm run build`, `npm run seed`, and `npm run dev`. The API listens on port 3000 by default. `PORT`, `HOST`, and `RELAY_DATA_DIR` configure the listener and data directory. TypeORM runs pending migrations when the API starts. The seed can run again without overwriting existing records.

The demo banner promotes `product-b`. To fetch its Polish copy, request `http://localhost:3000/v1/banners?productId=product-a&locale=pl-PL&format=wide`. The same request with `productId=product-b` returns an empty placement.

```tsx
import { RelayBanner } from '@your-scope/relay';

<RelayBanner
  apiUrl="https://relay.example.com"
  productId="product-a"
  locale="pl-PL"
  format="wide"
/>
```

React Web accepts a `className` on the root link. React Native accepts `style` and selects the native entry through the `react-native` export condition. Use `@your-scope/relay/native` for setups that require an explicit native import. For native development, use an API address reachable from the simulator or device.

Relay stores a randomly generated installation ID in browser local storage or React Native AsyncStorage. Native apps should install and link `@react-native-async-storage/async-storage` and `react-native-get-random-values` with their app's package manager and rebuild the native app. Pass the native `visible` prop when a parent container controls viewability, such as a clipped list or an obscured screen. Relay also checks the foreground state and viewport before recording an impression.

`npm test` checks the real API against a temporary SQLite database and renders both component entry points with React's test renderer. The native test substitutes host components and records calls to `Linking`.

## Relay Studio

Set `RELAY_STUDIO_PASSWORD` to a strong password before running `npm run dev`, then sign in at `http://localhost:5173`. Studio sessions expire after eight hours or when the API restarts. Set `VITE_RELAY_API_URL` when Studio and the API run on different addresses.

Studio saves uploaded PNG, JPEG, WebP and GIF images up to 10 MB in the `media` subdirectory of `RELAY_DATA_DIR`. Keep that directory and the SQLite database on the same persistent volume. Asset URLs serve uploaded files directly to product clients. Saving a draft leaves the public snapshot available until the next publication.

Set `AI_GATEWAY_API_KEY` on the API server to enable translations. Vercel deployments can use `VERCEL_OIDC_TOKEN`. Set `RELAY_TRANSLATION_MODEL` to override the default Gateway model, `openai/gpt-5.4-mini`. Generate translations saves the draft and replaces its non-source language copy. Select a language to edit and preview its copy or regenerate that language individually. Publish to make the localized copy public.
