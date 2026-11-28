import type { Candle } from '@openview/shared'
import { describe, expect, it, vi } from 'vitest'
import { createServer } from '../app.ts'
import { UpstreamError } from '../errors.ts'
import type { CandleSource, CandlesQuery } from '../market/types.ts'

const candle: Candle = {
  time: 1795893300000,
  open: 59_313.93,
  high: 59_336.53,
  low: 59_259.05,
  close: 59_317.59,
  volume: 12.79,
}

function stubSource(error?: Error) {
  const fetchCandles = vi.fn(async (_query: CandlesQuery): Promise<Candle[]> => {
    if (error) throw error
    return [candle]
  })
  return { source: { fetchCandles } satisfies CandleSource, fetchCandles }
}

describe('GET /api/candles', () => {
  it('returns candles for the normalized query', async () => {
    const { source, fetchCandles } = stubSource()
    const app = await createServer({ candleSource: source })

    const response = await app.inject({ url: '/api/candles?symbol=btcusdt&interval=15m&limit=2' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ symbol: 'BTCUSDT', interval: '15m', candles: [candle] })
    expect(fetchCandles).toHaveBeenCalledWith({
      symbol: 'BTCUSDT',
      interval: '15m',
      limit: 2,
      endTime: undefined,
    })
    await app.close()
  })

  it('applies defaults for a bare symbol', async () => {
    const { source, fetchCandles } = stubSource()
    const app = await createServer({ candleSource: source })

    const response = await app.inject({ url: '/api/candles?symbol=ETHUSDT' })

    expect(response.statusCode).toBe(200)
    expect(fetchCandles).toHaveBeenCalledWith(
      expect.objectContaining({ interval: '15m', limit: 300 }),
    )
    await app.close()
  })

  it('rejects an invalid interval with a JSON error', async () => {
    const { source } = stubSource()
    const app = await createServer({ candleSource: source })

    const response = await app.inject({ url: '/api/candles?symbol=BTCUSDT&interval=7m' })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: 'bad_request' })
    await app.close()
  })

  it('rejects a missing symbol', async () => {
    const { source } = stubSource()
    const app = await createServer({ candleSource: source })

    const response = await app.inject({ url: '/api/candles' })

    expect(response.statusCode).toBe(400)
    expect(response.json()).toMatchObject({ error: 'bad_request' })
    await app.close()
  })

  it('maps upstream failures to 502 without leaking details', async () => {
    const { source } = stubSource(new UpstreamError('exchange responded with 451'))
    const app = await createServer({ candleSource: source })

    const response = await app.inject({ url: '/api/candles?symbol=BTCUSDT' })

    expect(response.statusCode).toBe(502)
    expect(response.json()).toEqual({
      error: 'upstream_error',
      message: 'exchange responded with 451',
    })
    await app.close()
  })

  it('hides unexpected errors behind a generic 500', async () => {
    const { source } = stubSource(new Error('secret internal detail'))
    const app = await createServer({ candleSource: source })

    const response = await app.inject({ url: '/api/candles?symbol=BTCUSDT' })

    expect(response.statusCode).toBe(500)
    expect(response.json()).toEqual({ error: 'internal_error' })
    await app.close()
  })

  it('is absent when no candle source is configured', async () => {
    const app = await createServer()
    const response = await app.inject({ url: '/api/candles?symbol=BTCUSDT' })

    expect(response.statusCode).toBe(404)
    await app.close()
  })
})
