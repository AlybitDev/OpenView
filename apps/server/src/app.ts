import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { ApiErrorBody, ExchangeSummary } from '@openview/shared'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify'
import type { Accounts } from './agent/accounts.ts'
import type { ProviderSetup } from './agent/providers.ts'
import { ApiError } from './errors.ts'
import type { CandleStreamHub } from './market/stream.ts'
import type { CandleSource } from './market/types.ts'
import { registerAgentRoutes } from './routes/agent.ts'
import { registerCandleRoutes } from './routes/candles.ts'
import { registerExchangeRoute } from './routes/exchange.ts'
import { registerStreamRoute } from './routes/stream.ts'

export interface ServerOptions {
  /** Directory containing the built web app (index.html + assets). */
  webDist?: string
  /** Serve the built web app and fall back to index.html for client routes. */
  serveStatic?: boolean
  /** Market data source; routes are only registered when present. */
  candleSource?: CandleSource
  /** Live candle fan-out; the SSE route is only registered when present. */
  liveStream?: CandleStreamHub
  /** Public metadata for the active exchange; `/api/exchange` is registered when present. */
  exchange?: ExchangeSummary
  /** The model behind the chat panel; MCP works without one. */
  agent?: ProviderSetup
  /** Let other machines use the assistant. */
  agentNetwork?: boolean
  /** Sign-ins the panel can switch between. */
  accounts?: Accounts
  logger?: FastifyServerOptions['logger']
}

export async function createServer(options: ServerOptions = {}): Promise<FastifyInstance> {
  const {
    webDist,
    serveStatic = false,
    candleSource,
    liveStream,
    exchange,
    logger = false,
  } = options
  const app = Fastify({ logger })
  const indexFile = webDist ? join(webDist, 'index.html') : null
  const hasBuild = indexFile !== null && existsSync(indexFile)

  app.get('/api/health', async () => ({ status: 'ok', uptime: Math.round(process.uptime()) }))

  if (exchange) {
    registerExchangeRoute(app, exchange)
  }

  if (candleSource) {
    registerCandleRoutes(app, candleSource)
  }

  const activeStreams = new Set<() => void>()

  if (liveStream) {
    registerStreamRoute(app, liveStream, activeStreams)
  }

  if (candleSource) {
    registerAgentRoutes(app, candleSource, activeStreams, undefined, options.agent, options.agentNetwork, options.accounts)
    app.addHook('onClose', async () => options.accounts?.close())
  }

  // An open SSE response never completes on its own; end them before Fastify
  // waits for the HTTP server to drain.
  app.addHook('preClose', async () => {
    for (const close of [...activeStreams]) close()
    activeStreams.clear()
  })

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      reply.code(error.statusCode)
      return { error: error.code, message: error.message } satisfies ApiErrorBody
    }

    request.log.error(error)
    reply.code(500)
    return { error: 'internal_error' } satisfies ApiErrorBody
  })

  if (serveStatic && webDist && hasBuild) {
    await app.register(fastifyStatic, { root: webDist })
  }

  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?')[0] ?? ''
    if (path === '/api' || path.startsWith('/api/')) {
      reply.code(404)
      return { error: 'not_found', path: request.url } satisfies ApiErrorBody & { path: string }
    }

    if (!serveStatic) {
      reply.code(503)
      return {
        error: 'internal_error',
        message: 'Static serving is disabled in development. Use the Vite dev server.',
      } satisfies ApiErrorBody
    }

    if (!webDist || !hasBuild) {
      reply.code(503)
      return {
        error: 'internal_error',
        message: 'Web build not found. Run `npm run build` first.',
      } satisfies ApiErrorBody
    }

    return reply.sendFile('index.html')
  })

  return app
}
