import { describe, expect, it } from 'vitest'
import { loadHistory } from './backtestRunner'

const candle = (time: number) => ({ time, open: 1, high: 1, low: 1, close: 1, volume: 1 })

describe('loading history for a test', () => {
  it('pages back until it has enough, or there is no more', async () => {
    const all = Array.from({ length: 2500 }, (_, i) => candle(i))
    const fetch = async ({ limit = 500, endTime }: { limit?: number; endTime?: number }) => ({
      symbol: 'BTCUSDT',
      interval: '1h' as const,
      candles: all.filter((c) => endTime === undefined || c.time <= endTime).slice(-limit),
    })
    const some = await loadHistory('BTCUSDT', '1h', 1500, fetch)
    expect([some.length, some[0]?.time, some.at(-1)?.time]).toEqual([1500, 1000, 2499])
    expect(await loadHistory('BTCUSDT', '1h', 4000, fetch)).toHaveLength(2500)
  })
})
