import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Mirrors apps/server/src/config.ts so `PORT`/`HOST` move both processes together.
const apiHost = process.env.HOST ?? '127.0.0.1'
const apiPort = process.env.PORT ?? '8787'
const apiHostForUrl = apiHost.includes(':') ? `[${apiHost}]` : apiHost

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The API and the live stream are served by apps/server; the browser only
    // ever talks to the Vite origin, so no CORS or exchange URLs in the client.
    proxy: {
      '/api': `http://${apiHostForUrl}:${apiPort}`,
      '/ws': { target: `ws://${apiHostForUrl}:${apiPort}`, ws: true },
    },
  },
})
