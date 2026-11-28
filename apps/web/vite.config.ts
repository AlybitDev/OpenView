import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Mirrors apps/server/src/config.ts so `PORT`/`HOST` move both processes together.
const apiHost = process.env.HOST ?? '127.0.0.1'
// Same fallback as apps/server/src/config.ts, so an invalid PORT cannot point
// the proxy at a port the server never bound.
const parsedPort = Number.parseInt(process.env.PORT ?? '', 10)
const apiPort =
  Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : 8787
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
