/** Fetches the history a test needs and keeps the result for the chart to show. */
import { MAX_CANDLE_LIMIT, type Candle, type Interval } from '@openview/shared'
import { backtest, type BacktestResult, type Strategy } from '../chart/backtest'
import { fetchCandles } from './api'

export const DEFAULT_TEST_BARS = 1000
export const MAX_TEST_BARS = 5000

export interface Backtest {
  symbol: string
  interval: Interval
  strategy: Strategy
  result: BacktestResult
}

let current: Backtest | null = null
const listeners = new Set<() => void>()

export const backtestStore = {
  get: (): Backtest | null => current,
  set(next: Backtest | null): void {
    current = next
    for (const listener of listeners) listener()
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

/** The newest `bars` bars, oldest first, fetched a page at a time. */
export async function loadHistory(
  symbol: string,
  interval: Interval,
  bars: number,
  fetch: typeof fetchCandles = fetchCandles,
): Promise<Candle[]> {
  let history: Candle[] = []
  while (history.length < bars) {
    const oldest = history[0]
    const limit = Math.min(MAX_CANDLE_LIMIT, bars - history.length)
    const { candles } = await fetch({ symbol, interval, limit, ...(oldest ? { endTime: oldest.time - 1 } : {}) })
    const older = oldest ? candles.filter((candle) => candle.time < oldest.time) : candles
    if (older.length === 0) break
    history = [...older, ...history]
  }
  return history
}

export async function runBacktest(symbol: string, interval: Interval, strategy: Strategy, bars: number): Promise<Backtest> {
  const candles = await loadHistory(symbol, interval, bars)
  // The newest bar has not finished, so no rule may be judged on it.
  const run = { symbol, interval, strategy, result: backtest(candles.slice(0, -1), strategy) }
  backtestStore.set(run)
  return run
}
