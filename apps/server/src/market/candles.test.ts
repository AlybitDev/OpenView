import type { Candle } from '@openview/shared'
import { describe, expect, it, vi } from 'vitest'
import { createCandleService } from './candles.ts'
import type { MarketDataAdapter } from './types.ts'

const candle: Candle = { time: 1, open: 2, high: 3, low: 1, close: 2.5, volume: 10 }

function fakeAdapter() {
  const fetchCandles = vi.fn(async (): Promise<Candle[]> => [candle])
  return { adapter: { name: 'fake', fetchCandles } satisfies MarketDataAdapter, fetchCandles }
}

const latest = { symbol: 'BTCUSDT', interval: '15m' as const, limit: 500 }
const history = { ...latest, endTime: 1_795_893_300_000 }

describe('createCandleService', () => {
  it('reuses the latest page for 15 seconds', async () => {
    let now = 0
    const { adapter, fetchCandles } = fakeAdapter()
    const service = createCandleService(adapter, { now: () => now })

    await service.fetchCandles(latest)
    await service.fetchCandles(latest)
    expect(fetchCandles).toHaveBeenCalledTimes(1)

    now += 14_999
    await service.fetchCandles(latest)
    expect(fetchCandles).toHaveBeenCalledTimes(1)

    now += 2
    await service.fetchCandles(latest)
    expect(fetchCandles).toHaveBeenCalledTimes(2)
  })

  it('keeps history windows for five minutes', async () => {
    let now = 0
    const { adapter, fetchCandles } = fakeAdapter()
    const service = createCandleService(adapter, { now: () => now })

    await service.fetchCandles(history)
    now += 4 * 60_000
    await service.fetchCandles(history)
    expect(fetchCandles).toHaveBeenCalledTimes(1)

    now += 61_000
    await service.fetchCandles(history)
    expect(fetchCandles).toHaveBeenCalledTimes(2)
  })

  it('keys the cache by symbol, interval, limit and endTime', async () => {
    const { adapter, fetchCandles } = fakeAdapter()
    const service = createCandleService(adapter)

    await service.fetchCandles(latest)
    await service.fetchCandles({ ...latest, symbol: 'ETHUSDT' })
    await service.fetchCandles({ ...latest, interval: '1h' })
    await service.fetchCandles({ ...latest, limit: 100 })
    await service.fetchCandles({ ...latest, endTime: 1 })
    await service.fetchCandles(latest)

    expect(fetchCandles).toHaveBeenCalledTimes(5)
  })

  it('honours custom TTLs', async () => {
    let now = 0
    const { adapter, fetchCandles } = fakeAdapter()
    const service = createCandleService(adapter, {
      ttlMs: { latest: 1_000, history: 1_000 },
      now: () => now,
    })

    await service.fetchCandles(latest)
    now += 1_001
    await service.fetchCandles(latest)
    expect(fetchCandles).toHaveBeenCalledTimes(2)
  })
})
