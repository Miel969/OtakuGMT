import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { radioMetadataPlugin } from './src/plugins/viteRadioMetadata.ts';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    radioMetadataPlugin(),
  ],
  server: {
    // The worker keeps local D1 state under cloudflare-worker/.wrangler; every
    // community API write touches those sqlite files. Without this the watcher
    // treats them as source changes and full-reloads the app on every request.
    watch: {
      ignored: ['**/cloudflare-worker/**'],
    },
    // Proxy the community API to a local `wrangler dev` (emulated D1) so dev
    // exercises the real worker code with no duplicated logic.
    proxy: {
      '/api/community': {
        target: process.env.COMMUNITY_WORKER_DEV || 'http://127.0.0.1:8787',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
