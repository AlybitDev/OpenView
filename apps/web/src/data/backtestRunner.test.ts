import { describe, expect, it } from 'vitest'
import { parseStrategy } from '../chart/backtest'
import { backtestStore, loadHistory, runBacktest } from './backtestRunner'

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

describe('running a test', () => {
  const hour = 3_600_000
  const strategy = parseStrategy({ entry: [{ left: 1, op: 'above', right: 0 }], stop_percent: 50 })
  const all = Array.from({ length: 200 }, (_, i) => candle(i * hour))
  const fetch = async ({ limit = 500 }: { limit?: number }) => ({
    symbol: 'BTCUSDT',
    interval: '1h' as const,
    candles: all.slice(-limit),
  })

  it('tests as many finished bars as asked, keeping the newest once it has closed', async () => {
    const open = await runBacktest('BTCUSDT', '1h', strategy, 100, fetch, () => 199 * hour + 60_000)
    expect([open.result.bars, open.result.to]).toEqual([100, 198 * hour])
    const closed = await runBacktest('BTCUSDT', '1h', strategy, 100, fetch, () => 200 * hour + 60_000)
    expect([closed.result.bars, closed.result.to]).toEqual([100, 199 * hour])
  })

  it('does not show a run that a later one or a clear has overtaken', async () => {
    const slow = runBacktest('BTCUSDT', '1h', strategy, 100, fetch)
    backtestStore.set(null)
    await slow
    expect(backtestStore.get()).toBeNull()
    const older = runBacktest('BTCUSDT', '1h', strategy, 100, fetch)
    await Promise.all([older, runBacktest('ETHUSDT', '1h', strategy, 100, fetch)])
    expect(backtestStore.get()?.symbol).toBe('ETHUSDT')
  })
})
