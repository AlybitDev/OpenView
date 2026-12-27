import { describe, expect, it, vi } from 'vitest'
import { createServer } from '../app.ts'
import type { CandleStreamHub, StreamEvent } from '../market/stream.ts'

function stubHub() {
  const subscribe = vi.fn((_key: unknown, _listener: (event: StreamEvent) => void) => ({
    close: () => {},
  }))
  const hub: CandleStreamHub = {
    subscribe,
    upstreamCount: () => 0,
    shutdown: () => {},
  }
  return { hub, subscribe }
}

describe('GET /api/stream', () => {
  it('rejects invalid parameters before opening a stream', async () => {
    const { hub, subscribe } = stubHub()
    const app = await createServer({ liveStream: hub })

    const response = await app.inject({ url: '/api/stream?symbol=BTCUSDT&interval=7m' })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: 'bad_request' })
    expect(subscribe).not.toHaveBeenCalled()
    await app.close()
  })

  it('is absent when no stream hub is configured', async () => {
    const app = await createServer()
    const response = await app.inject({ url: '/api/stream?symbol=BTCUSDT' })

    expect(response.statusCode).toBe(404)
    await app.close()
  })

  it('subscribes every market of a shared stream', async () => {
    const { hub, subscribe } = stubHub()
    const app = await createServer({ liveStream: hub })
    const address = await app.listen({ port: 0, host: '127.0.0.1' })
    const abort = new AbortController()

    const response = await fetch(`${address}/api/stream?streams=BTCUSDT:1h,ethusdt:15m`, { signal: abort.signal })
    await response.body?.getReader().read()

    expect(subscribe.mock.calls.map(([key]) => key)).toEqual([
      { symbol: 'BTCUSDT', interval: '1h' },
      { symbol: 'ETHUSDT', interval: '15m' },
    ])
    abort.abort()
    await app.close()
  })

  it('rejects a bad entry in the list', async () => {
    const { hub, subscribe } = stubHub()
    const app = await createServer({ liveStream: hub })

    const response = await app.inject({ url: '/api/stream?streams=BTCUSDT:1h,ETHUSDT:7m' })

    expect(response.statusCode).toBe(400)
    expect(subscribe).not.toHaveBeenCalled()
    await app.close()
  })
})
