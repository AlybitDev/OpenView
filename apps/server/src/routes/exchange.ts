import type { ExchangeSummary } from '@openview/shared'
import type { FastifyInstance } from 'fastify'

/**
 * Tells the browser which exchange is feeding the chart. Only public metadata
 * is exposed; endpoint overrides and credentials stay on the server.
 */
export function registerExchangeRoute(app: FastifyInstance, exchange: ExchangeSummary): void {
  app.get('/api/exchange', async () => exchange)
}
