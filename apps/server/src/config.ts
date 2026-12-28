import { fileURLToPath } from 'node:url'
import { resolveExchangeId, type ExchangeId } from './market/exchanges.ts'

export interface ServerConfig {
  port: number
  host: string
  /**
   * `AGENT_NETWORK=all` lets every machine that can reach the server use the
   * assistant; by default only this one can.
   */
  agentNetwork: boolean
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
    agentNetwork: env.AGENT_NETWORK === 'all',
    exchange: resolveExchangeId(env.EXCHANGE),
    webDist: fileURLToPath(new URL('../../web/dist', import.meta.url)),
    serveStatic: env.NODE_ENV !== 'development',
  }
}

/**
 * Where a process on this machine reaches `/mcp`, which only accepts loopback.
 * Empty when `HOST` is one particular network address, which has no loopback.
 */
export function loopbackMcpUrl(config: Pick<ServerConfig, 'host' | 'port'>): string {
  const names: Record<string, string> = {
    '0.0.0.0': '127.0.0.1',
    '::': '127.0.0.1',
    '127.0.0.1': '127.0.0.1',
    localhost: 'localhost',
    '::1': '[::1]',
  }
  const name = names[config.host]
  return name ? `http://${name}:${config.port}/mcp` : ''
}
