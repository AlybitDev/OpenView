/** Candle intervals supported by every data adapter (Binance-compatible names). */
export const INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const

export type Interval = (typeof INTERVALS)[number]

/** A single OHLCV bar. `time` is the interval start in ms since the Unix epoch. */
export interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}
