/** Candle intervals supported by every data adapter (Binance-compatible names). */
export const INTERVALS = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w'] as const

export type Interval = (typeof INTERVALS)[number]

/** Upper bound for candles returned by one request. */
export const MAX_CANDLE_LIMIT = 1000

/** A single OHLCV bar. `time` is the interval start in ms since the Unix epoch. */
export interface Candle {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface CandlesResponse {
  symbol: string
  interval: Interval
  candles: Candle[]
}

/** The exchange the server is reading from. Safe to expose: no credentials. */
export interface ExchangeSummary {
  /** Stable machine id, e.g. `binance` or `binance_us`. */
  id: string
  /** Human label, e.g. `Binance.US`. */
  label: string
  /** Copy for symbol pickers, e.g. `Binance.US spot pairs`. */
  symbolHint: string
}

export interface ApiErrorBody {
  error: ErrorCode
  message?: string
}

export type ErrorCode =
  | 'bad_request'
  | 'not_found'
  | 'upstream_error'
  | 'internal_error'

export function isInterval(value: string): value is Interval {
  return (INTERVALS as readonly string[]).includes(value)
}
