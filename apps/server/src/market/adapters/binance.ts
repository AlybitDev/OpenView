import type { Candle } from '@openview/shared'
import { UpstreamError } from '../../errors.ts'
import type { CandlesQuery, MarketDataAdapter } from '../types.ts'

const KLINES_PATH = '/api/v3/klines'

export interface BinanceAdapterOptions {
  /** Defaults to `binance`; Binance.US shares the protocol but not the name. */
  name?: string
  /** Defaults to the public API; override for Binance.US or a mirror. */
  baseUrl?: string
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

/**
 * Binance spot klines. Rows are `[openTime, open, high, low, close, volume, ...]`
 * with numbers encoded as strings. Binance.US speaks the same dialect.
 */
export function createBinanceAdapter(options: BinanceAdapterOptions = {}): MarketDataAdapter {
  const configured = options.baseUrl?.trim()
  const baseUrl = (configured ? configured : 'https://api.binance.com').replace(/\/+$/, '')
  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 5_000

  return {
    name: options.name?.trim() || 'binance',

    async fetchCandles(query: CandlesQuery): Promise<Candle[]> {
      const url = new URL(`${baseUrl}${KLINES_PATH}`)
      url.searchParams.set('symbol', query.symbol)
      url.searchParams.set('interval', query.interval)
      url.searchParams.set('limit', String(query.limit))
      if (query.endTime !== undefined) url.searchParams.set('endTime', String(query.endTime))

      let response: Response
      try {
        response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) })
      } catch {
        // Never echo the underlying message: `fetch` includes the request URL,
        // which may carry credentials, and this string reaches the client.
        throw new UpstreamError('exchange request failed')
      }

      if (!response.ok) {
        throw new UpstreamError(`exchange responded with ${response.status}`)
      }

      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        throw new UpstreamError('exchange returned invalid JSON')
      }

      if (!Array.isArray(payload)) {
        throw new UpstreamError('exchange returned an unexpected payload')
      }

      return payload.flatMap(toCandle)
    },
  }
}

/** Converts one kline row, skipping anything malformed instead of failing the batch. */
function toCandle(row: unknown): Candle[] {
  if (!Array.isArray(row) || row.length < 6) return []

  const [time, open, high, low, close, volume] = row as unknown[]
  const values = [time, open, high, low, close, volume].map(toNumber)
  if (values.some((value) => value === null)) return []

  const [t, o, h, l, c, v] = values
  if (t == null || o == null || h == null || l == null || c == null || v == null) return []

  return [{ time: t, open: o, high: h, low: l, close: c, volume: v }]
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  // Number('') and Number('  ') are 0, which would fabricate a price.
  if (trimmed === '') return null

  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}
