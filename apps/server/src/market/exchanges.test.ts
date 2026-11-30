import { describe, expect, it } from 'vitest'
import {
  createExchangeAdapter,
  DEFAULT_EXCHANGE_ID,
  EXCHANGES,
  exchangeDefinition,
  exchangeStreamUrl,
  exchangeSummary,
  parseExchangeId,
  resolveExchangeId,
} from './exchanges.ts'

const key = { symbol: 'BTCUSDT', interval: '15m' as const }
const query = { ...key, limit: 2 }

function recordingFetch(seen: URL[]): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0]) => {
    seen.push(new URL(String(input)))
    return new Response('[]', { status: 200 })
  }) as typeof fetch
}

describe('exchange ids', () => {
  it('accepts the documented aliases', () => {
    expect(parseExchangeId('binance')).toBe('binance')
    for (const alias of ['binance_us', 'binance-us', 'binance.us', 'binanceus', 'US', ' us ']) {
      expect(parseExchangeId(alias)).toBe('binance_us')
    }
  })

  it('rejects unknown values so the caller can decide', () => {
    expect(parseExchangeId(undefined)).toBeNull()
    expect(parseExchangeId('kraken')).toBeNull()
    expect(parseExchangeId('')).toBeNull()
    for (const inherited of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      expect(parseExchangeId(inherited)).toBeNull()
    }
  })

  it('defaults to Binance', () => {
    expect(resolveExchangeId(undefined)).toBe(DEFAULT_EXCHANGE_ID)
    expect(resolveExchangeId('typo')).toBe('binance')
    expect(resolveExchangeId('binance-us')).toBe('binance_us')
  })
})

describe('exchange definitions', () => {
  it('keeps Binance and Binance.US endpoints distinct', () => {
    expect(EXCHANGES.binance).toMatchObject({
      label: 'Binance',
      restUrl: 'https://api.binance.com',
      streamUrl: 'wss://stream.binance.com:9443',
      restUrlEnv: 'BINANCE_API_URL',
      streamUrlEnv: 'BINANCE_STREAM_URL',
    })
    expect(EXCHANGES.binance_us).toMatchObject({
      label: 'Binance.US',
      restUrl: 'https://api.binance.us',
      streamUrl: 'wss://stream.binance.us:9443',
      restUrlEnv: 'BINANCE_US_API_URL',
      streamUrlEnv: 'BINANCE_US_STREAM_URL',
    })
  })

  it('looks definitions up by id', () => {
    expect(exchangeDefinition('binance_us')).toBe(EXCHANGES.binance_us)
  })
})

describe('createExchangeAdapter', () => {
  it('labels the adapter with the exchange id', () => {
    expect(createExchangeAdapter(EXCHANGES.binance).name).toBe('binance')
    expect(createExchangeAdapter(EXCHANGES.binance_us).name).toBe('binance_us')
  })

  it('queries Binance.US at its own REST base by default', async () => {
    const seen: URL[] = []
    const adapter = createExchangeAdapter(EXCHANGES.binance_us, {
      fetchImpl: recordingFetch(seen),
    })

    await adapter.fetchCandles(query)

    expect(seen[0]?.origin).toBe('https://api.binance.us')
    expect(seen[0]?.pathname).toBe('/api/v3/klines')
    expect(seen[0]?.searchParams.get('symbol')).toBe('BTCUSDT')
  })

  it('lets an environment override replace the base URL', async () => {
    const seen: URL[] = []
    const adapter = createExchangeAdapter(EXCHANGES.binance, {
      baseUrl: 'https://mirror.example/',
      fetchImpl: recordingFetch(seen),
    })

    await adapter.fetchCandles(query)

    expect(seen[0]?.origin).toBe('https://mirror.example')
    expect(seen[0]?.pathname).toBe('/api/v3/klines')
  })
})

describe('exchangeStreamUrl', () => {
  it('builds the exchange stream URL', () => {
    expect(exchangeStreamUrl(EXCHANGES.binance, key)).toBe(
      'wss://stream.binance.com:9443/ws/btcusdt@kline_15m',
    )
    expect(exchangeStreamUrl(EXCHANGES.binance_us, key)).toBe(
      'wss://stream.binance.us:9443/ws/btcusdt@kline_15m',
    )
  })

  it('prefers a non-blank override', () => {
    expect(exchangeStreamUrl(EXCHANGES.binance, key, 'wss://example.test/')).toBe(
      'wss://example.test/ws/btcusdt@kline_15m',
    )
    expect(exchangeStreamUrl(EXCHANGES.binance_us, key, '   ')).toBe(
      'wss://stream.binance.us:9443/ws/btcusdt@kline_15m',
    )
  })
})

describe('exchangeSummary', () => {
  it('exposes display metadata only', () => {
    expect(exchangeSummary(EXCHANGES.binance_us)).toEqual({
      id: 'binance_us',
      label: 'Binance.US',
      symbolHint: 'Binance.US spot pairs',
    })
  })
})
