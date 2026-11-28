import type { Candle } from '@openview/shared'
import { createCachedFetcher } from './cachedFetcher.ts'
import type { CandleSource, CandlesQuery, MarketDataAdapter } from './types.ts'

export interface CandleServiceOptions {
  /** How long candles are reused. The latest page moves; older windows do not. */
  ttlMs?: { latest: number; history: number }
  now?: () => number
}

/**
 * Wraps an adapter with a short-lived cache. Every viewer shares these entries,
 * so N browsers watching BTCUSDT/15m still cost one upstream request per TTL.
 */
export function createCandleService(
  adapter: MarketDataAdapter,
  options: CandleServiceOptions = {},
): CandleSource {
  const ttl = options.ttlMs ?? { latest: 15_000, history: 5 * 60_000 }

  const fetchCandles = createCachedFetcher<CandlesQuery, Candle[]>({
    load: (query) => adapter.fetchCandles(query),
    keyOf: (query) =>
      `${query.symbol}|${query.interval}|${query.limit}|${query.endTime ?? 'latest'}`,
    ttlMs: (query) => (query.endTime === undefined ? ttl.latest : ttl.history),
    now: options.now,
  })

  return { fetchCandles }
}
