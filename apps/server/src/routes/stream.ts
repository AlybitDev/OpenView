import type { CandleStreamHub, LiveCandle } from '../market/stream.ts'
import type { FastifyInstance } from 'fastify'
import { ApiError } from '../errors.ts'
import { parseCandlesQuery } from '../market/query.ts'

const HEARTBEAT_MS = 15_000

/**
 * Server-sent events: one upstream exchange socket feeds every connected
 * browser, and the client needs nothing beyond `EventSource`.
 */
export function registerStreamRoute(app: FastifyInstance, hub: CandleStreamHub): void {
  app.get('/api/stream', (request, reply) => {
    const parsed = parseCandlesQuery(request.query)
    if (!parsed.ok) {
      throw new ApiError('bad_request', parsed.message, 400)
    }

    const key = { symbol: parsed.value.symbol, interval: parsed.value.interval }

    reply.hijack()
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    reply.raw.write(': connected\n\n')

    const subscription = hub.subscribe(key, (candle: LiveCandle) => {
      reply.raw.write(`data: ${JSON.stringify(candle)}\n\n`)
    })

    const heartbeat = setInterval(() => {
      reply.raw.write(': ping\n\n')
    }, HEARTBEAT_MS)

    request.raw.on('close', () => {
      clearInterval(heartbeat)
      subscription.close()
    })
  })
}
