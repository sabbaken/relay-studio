import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@relay/contracts': fileURLToPath(new URL('../../packages/contracts/src/index.ts', import.meta.url)),
      '@sabbaken/relay': fileURLToPath(new URL('../../packages/relay/src/index.tsx', import.meta.url)),
    },
  },
  plugins: [react(), tailwindcss()],
});
