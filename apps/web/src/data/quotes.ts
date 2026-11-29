import type { Candle } from '@openview/shared'

/** Everything the watchlist and its detail card need from a daily series. */
export interface Quote {
  symbol: string
  price: number
  open: number
  high: number
  low: number
  volume: number
  /** Close of the previous daily bar; the reference for the change. */
  previousClose: number
  change: number
  changePercent: number
  /** Mean daily volume over the previous bars, for the volume bar. */
  averageVolume: number
}

/**
 * A quote from daily candles: the newest bar is today, the previous close is
 * yesterday. Only the last 30 completed bars feed the average, so one quiet day
 * does not drag it around.
 */
export function quoteFromCandles(symbol: string, candles: readonly Candle[]): Quote | null {
  const last = candles[candles.length - 1]
  if (!last) return null

  const previous = candles[candles.length - 2]
  const previousClose = previous?.close ?? last.open
  const change = last.close - previousClose
  const changePercent = previousClose === 0 ? 0 : (change / previousClose) * 100

  const history = candles.slice(Math.max(0, candles.length - 31), candles.length - 1).slice(-30)
  const total = history.reduce((sum, candle) => sum + candle.volume, 0)
  const averageVolume = history.length > 0 ? total / history.length : last.volume

  return {
    symbol: symbol.toUpperCase(),
    price: last.close,
    open: last.open,
    high: last.high,
    low: last.low,
    volume: last.volume,
    previousClose,
    change,
    changePercent,
    averageVolume,
  }
}
