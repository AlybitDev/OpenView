import type { CandleStreamHub, StreamKey } from '../market/stream.ts'
import type { FastifyInstance } from 'fastify'
import { ApiError } from '../errors.ts'
import { parseCandlesQuery } from '../market/query.ts'

const HEARTBEAT_MS = 15_000
const MAX_STREAMS = 32

/** `?streams=BTCUSDT:1h,ETHUSDT:15m`, or the single `?symbol=&interval=` form. */
function requestedStreams(query: unknown): { streams: StreamKey[]; tagged: boolean } {
  const list = (query as { streams?: unknown } | null)?.streams
  const tagged = list !== undefined
  if (tagged && (typeof list !== 'string' || list.split(',').length > MAX_STREAMS)) {
    throw new ApiError('bad_request', `streams must list at most ${MAX_STREAMS} symbol:interval pairs`, 400)
  }
  const wanted = tagged
    ? (list as string).split(',').map((entry) => {
        const [symbol, interval = ''] = entry.split(':')
        return { symbol, interval }
      })
    : [query]
  const streams = wanted.map((entry) => {
    const parsed = parseCandlesQuery(entry)
    if (!parsed.ok) throw new ApiError('bad_request', parsed.message, 400)
    return { symbol: parsed.value.symbol, interval: parsed.value.interval }
  })
  return { streams, tagged }
}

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
    const { streams, tagged } = requestedStreams(request.query)

    reply.hijack()
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })

    let heartbeat: ReturnType<typeof setInterval> | undefined
    const subscriptions: { close(): void }[] = []
    let closed = false

    const close = () => {
      if (closed) return
      closed = true
      if (heartbeat) clearInterval(heartbeat)
      for (const subscription of subscriptions) subscription.close()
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

    for (const stream of streams) {
      // A stalled client may already have been dropped by an earlier write.
      if (closed) break
      const key = `${stream.symbol}:${stream.interval}`
      subscriptions.push(
        hub.subscribe(stream, (event) => {
          if (event.type === 'resync') {
            send(`event: resync\ndata: ${JSON.stringify(tagged ? { key } : {})}\n\n`)
            return
          }
          send(`data: ${JSON.stringify(tagged ? { key, candle: event.candle } : event.candle)}\n\n`)
        }),
      )
    }

    heartbeat = setInterval(() => send(': ping\n\n'), HEARTBEAT_MS)

    request.raw.on('close', close)
  })
}
