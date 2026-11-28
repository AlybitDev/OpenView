/** A single OHLCV bar. `time` is the interval start in ms since the Unix epoch. */
export interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

/** Half-open range of candle indices currently drawn: `[from, to)`. */
export interface Viewport {
  from: number
  to: number
}
