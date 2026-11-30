import { describe, expect, it, vi } from 'vitest'
import { UpstreamError } from '../../errors.ts'
import { createBinanceAdapter } from './binance.ts'

const ROW = [
  1795893300000,
  '59313.93000000',
  '59336.53000000',
  '59259.05000000',
  '59317.59000000',
  '12.79695000',
  1795894199999,
  '758797.78608490',
  8366,
]

function fakeFetch(
  handler: (url: URL, init?: RequestInit) => Response | Promise<Response>,
): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
    handler(new URL(String(input)), init)) as typeof fetch
}

const query = { symbol: 'BTCUSDT', interval: '15m' as const, limit: 2 }

describe('createBinanceAdapter', () => {
  it('maps klines into candles', async () => {
    const adapter = createBinanceAdapter({
      fetchImpl: fakeFetch(() => new Response(JSON.stringify([ROW]), { status: 200 })),
    })

    await expect(adapter.fetchCandles(query)).resolves.toEqual([
      {
        time: 1795893300000,
        open: 59313.93,
        high: 59336.53,
        low: 59259.05,
        close: 59317.59,
        volume: 12.79695,
      },
    ])
  })

  it('sends the query upstream and honours a custom base URL', async () => {
    const seen: URL[] = []
    const adapter = createBinanceAdapter({
      baseUrl: 'https://api.binance.us/',
      fetchImpl: fakeFetch((url) => {
        seen.push(url)
        return new Response('[]', { status: 200 })
      }),
    })

    await adapter.fetchCandles({ ...query, limit: 5, endTime: 1795893300000 })

    const url = seen[0]
    expect(url?.origin).toBe('https://api.binance.us')
    expect(url?.pathname).toBe('/api/v3/klines')
    expect(url?.searchParams.get('symbol')).toBe('BTCUSDT')
    expect(url?.searchParams.get('interval')).toBe('15m')
    expect(url?.searchParams.get('limit')).toBe('5')
    expect(url?.searchParams.get('endTime')).toBe('1795893300000')
  })

  it('omits endTime for the latest page', async () => {
    const seen: URL[] = []
    const adapter = createBinanceAdapter({
      fetchImpl: fakeFetch((url) => {
        seen.push(url)
        return new Response('[]', { status: 200 })
      }),
    })

    await adapter.fetchCandles(query)
    expect(seen[0]?.searchParams.has('endTime')).toBe(false)
  })

  it('drops malformed rows instead of failing the batch', async () => {
    const adapter = createBinanceAdapter({
      fetchImpl: fakeFetch(
        () =>
          new Response(
            JSON.stringify([
              ROW,
              ['nope'],
              [],
              [1, 'x', '2', '3', '4', '5'],
              [1, '', '2', '3', '4', '5'],
              [1, '  ', '2', '3', '4', '5'],
            ]),
            { status: 200 },
          ),
      ),
    })

    const candles = await adapter.fetchCandles(query)
    expect(candles).toHaveLength(1)
  })

  it('reports HTTP failures as upstream errors without leaking the URL', async () => {
    const adapter = createBinanceAdapter({
      fetchImpl: fakeFetch(() => new Response('blocked', { status: 451 })),
    })

    const error = await adapter.fetchCandles(query).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(UpstreamError)
    expect((error as Error).message).toBe('exchange responded with 451')
    expect((error as Error).message).not.toContain('api.binance.com')
  })

  it('wraps network failures without echoing the request URL', async () => {
    const adapter = createBinanceAdapter({
      baseUrl: 'https://user:secret@mirror.example',
      fetchImpl: fakeFetch(() =>
        Promise.reject(new Error('connect ECONNREFUSED https://user:secret@mirror.example')),
      ),
    })

    const error = await adapter.fetchCandles(query).catch((reason: unknown) => reason)
    expect(error).toBeInstanceOf(UpstreamError)
    expect((error as Error).message).toBe('exchange request failed')
    expect((error as Error).message).not.toContain('secret')
  })

  it('treats a blank base URL as unset', async () => {
    const seen: URL[] = []
    const adapter = createBinanceAdapter({
      baseUrl: '   ',
      fetchImpl: fakeFetch((url) => {
        seen.push(url)
        return new Response('[]', { status: 200 })
      }),
    })

    await adapter.fetchCandles(query)
    expect(seen[0]?.origin).toBe('https://api.binance.com')
  })

  it('rejects invalid or unexpected payloads', async () => {
    const invalidJson = createBinanceAdapter({
      fetchImpl: fakeFetch(() => new Response('<html>', { status: 200 })),
    })
    await expect(invalidJson.fetchCandles(query)).rejects.toThrow('invalid JSON')

    const notAnArray = createBinanceAdapter({
      fetchImpl: fakeFetch(() => new Response('{"error":"nope"}', { status: 200 })),
    })
    await expect(notAnArray.fetchCandles(query)).rejects.toThrow('unexpected payload')
  })

  it('uses a timeout signal', async () => {
    const seen: (RequestInit | undefined)[] = []
    const adapter = createBinanceAdapter({
      fetchImpl: fakeFetch((_url, init) => {
        seen.push(init)
        return new Response('[]', { status: 200 })
      }),
    })

    await adapter.fetchCandles(query)
    expect(seen[0]?.signal).toBeInstanceOf(AbortSignal)
  })

  it('exposes its name', () => {
    expect(createBinanceAdapter().name).toBe('binance')
    expect(createBinanceAdapter({ name: 'binance_us' }).name).toBe('binance_us')
    expect(createBinanceAdapter({ name: '  ' }).name).toBe('binance')
  })
})

describe('createBinanceAdapter with real fixture shape', () => {
  it('accepts the documented Binance row layout', async () => {
    const adapter = createBinanceAdapter({
      fetchImpl: vi.fn(
        async () =>
          new Response(
            JSON.stringify([
              [1795893300000, '1.0', '2.0', '0.5', '1.5', '100.0', 1795894199999],
            ]),
            { status: 200 },
          ),
      ) as unknown as typeof fetch,
    })

    await expect(adapter.fetchCandles(query)).resolves.toEqual([
      { time: 1795893300000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 100 },
    ])
  })
})
