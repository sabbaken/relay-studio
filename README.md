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

`npm test` checks the real API against a temporary SQLite database and renders both component entry points with React's test renderer. The native test substitutes host components and records calls to `Linking`.
