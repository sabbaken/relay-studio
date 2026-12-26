# Relay Studio

- This is the React/Vite admin app. Keep Studio API calls in `src/api.ts` and reuse primitives in `src/components/ui/` and Studio components in `src/components/studio-ui.tsx`.
- Banner editing lives in `src/banner-editor.tsx` and canvas interactions in `src/banner-canvas.tsx`. Check preview and client rendering together when changing layer behavior.
- Studio runs on port 5173 by default. Set `VITE_RELAY_API_URL` when the API is on another address. Use `pnpm --filter @relay/admin check` for a scoped type check after building dependencies.
