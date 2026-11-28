import type { Candle, Interval } from '@openview/shared'

export interface CandlesQuery {
  symbol: string
  interval: Interval
  limit: number
  /** Return candles ending at or before this timestamp (ms). Omit for the latest. */
  endTime?: number
}

/** Anything that can serve candles: an exchange adapter, or a cache around one. */
export interface CandleSource {
  fetchCandles(query: CandlesQuery): Promise<Candle[]>
}

/** An exchange-specific implementation. Adapters normalize into our Candle type. */
export interface MarketDataAdapter extends CandleSource {
  readonly name: string
}
