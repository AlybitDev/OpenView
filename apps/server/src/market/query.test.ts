import { describe, expect, it } from 'vitest'
import { parseCandlesQuery } from './query.ts'

describe('parseCandlesQuery', () => {
  it('normalizes the symbol and applies defaults', () => {
    expect(parseCandlesQuery({ symbol: 'btcusdt' })).toEqual({
      ok: true,
      value: { symbol: 'BTCUSDT', interval: '15m', limit: 300 },
    })
  })

  it('accepts every supported interval', () => {
    for (const interval of ['1m', '5m', '15m', '1h', '4h', '1d']) {
      const result = parseCandlesQuery({ symbol: 'ETHUSDT', interval })
      expect(result.ok).toBe(true)
    }
  })

  it('rejects unknown intervals', () => {
    const result = parseCandlesQuery({ symbol: 'BTCUSDT', interval: '7m' })
    expect(result).toMatchObject({ ok: false })
    if (!result.ok) expect(result.message).toContain('interval must be one of')
  })

  it('rejects repeated or non-string intervals instead of defaulting', () => {
    expect(parseCandlesQuery({ symbol: 'BTCUSDT', interval: ['1h', '4h'] }).ok).toBe(false)
    expect(parseCandlesQuery({ symbol: 'BTCUSDT', interval: 60 }).ok).toBe(false)
  })

  it('rejects malformed symbols', () => {
    for (const symbol of ['', 'B', 'BTC-USDT', 'BTC USDT', 'BTC/USDT', 'x'.repeat(21)]) {
      expect(parseCandlesQuery({ symbol }).ok).toBe(false)
    }
    expect(parseCandlesQuery({}).ok).toBe(false)
  })

  it('bounds the limit', () => {
    expect(parseCandlesQuery({ symbol: 'BTCUSDT', limit: '1' })).toMatchObject({
      ok: true,
      value: { limit: 1 },
    })
    expect(parseCandlesQuery({ symbol: 'BTCUSDT', limit: '1000' }).ok).toBe(true)

    for (const limit of ['0', '1001', '2.5', 'abc', '-5']) {
      expect(parseCandlesQuery({ symbol: 'BTCUSDT', limit }).ok).toBe(false)
    }
  })

  it('parses an explicit end time', () => {
    const result = parseCandlesQuery({ symbol: 'BTCUSDT', endTime: '1795893300000' })
    expect(result).toMatchObject({ ok: true, value: { endTime: 1795893300000 } })
  })

  it('rejects a non-positive end time', () => {
    expect(parseCandlesQuery({ symbol: 'BTCUSDT', endTime: '0' }).ok).toBe(false)
    expect(parseCandlesQuery({ symbol: 'BTCUSDT', endTime: '-1' }).ok).toBe(false)
    expect(parseCandlesQuery({ symbol: 'BTCUSDT', endTime: 'soon' }).ok).toBe(false)
  })
})
