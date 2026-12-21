import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [react(), tailwindcss()],
  optimizeDeps: { include: ['@relay/contracts', '@your-scope/relay'] },
  build: { commonjsOptions: { include: [/node_modules/, /packages\/(relay|contracts)\/dist/] } },
});
