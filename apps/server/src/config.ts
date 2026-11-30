import { fileURLToPath } from 'node:url'
import { resolveExchangeId, type ExchangeId } from './market/exchanges.ts'

export interface ServerConfig {
  port: number
  host: string
  /** Market data exchange selected with `EXCHANGE`; defaults to Binance. */
  exchange: ExchangeId
  /** Absolute path to the built web app (apps/web/dist). */
  webDist: string
  /** Serve the built web app; off in dev, where Vite serves it on its own port. */
  serveStatic: boolean
}

const DEFAULT_PORT = 8787

function parsePort(value: string | undefined): number {
  const port = Number.parseInt(value ?? '', 10)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return DEFAULT_PORT
  return port
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: parsePort(env.PORT),
    host: env.HOST ?? '127.0.0.1',
    exchange: resolveExchangeId(env.EXCHANGE),
    webDist: fileURLToPath(new URL('../../web/dist', import.meta.url)),
    serveStatic: env.NODE_ENV !== 'development',
  }
}
