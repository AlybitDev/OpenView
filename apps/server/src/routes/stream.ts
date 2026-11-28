import type { CandleStreamHub } from '../market/stream.ts'
import type { FastifyInstance } from 'fastify'
import { ApiError } from '../errors.ts'
import { parseCandlesQuery } from '../market/query.ts'

const HEARTBEAT_MS = 15_000

/**
 * Server-sent events: one upstream exchange socket feeds every connected
 * browser. Stalled clients are disconnected rather than buffered — their
 * EventSource reconnects and resyncs from history.
 */
export function registerStreamRoute(
  app: FastifyInstance,
  hub: CandleStreamHub,
  activeStreams: Set<() => void>,
): void {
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

    let heartbeat: ReturnType<typeof setInterval> | undefined
    let subscription: { close(): void } | undefined
    let closed = false

    const close = () => {
      if (closed) return
      closed = true
      if (heartbeat) clearInterval(heartbeat)
      subscription?.close()
      activeStreams.delete(close)
      if (!reply.raw.writableEnded) reply.raw.end()
    }

    const send = (chunk: string) => {
      if (closed) return
      // `false` means the socket buffer is full: the client stopped reading.
      if (!reply.raw.write(chunk)) close()
    }

    activeStreams.add(close)
    send(': connected\n\n')

    subscription = hub.subscribe(key, (event) => {
      if (event.type === 'resync') {
        send('event: resync\ndata: {}\n\n')
        return
      }
      send(`data: ${JSON.stringify(event.candle)}\n\n`)
    })

    heartbeat = setInterval(() => send(': ping\n\n'), HEARTBEAT_MS)

    request.raw.on('close', close)
  })
}
