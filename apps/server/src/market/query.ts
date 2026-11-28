import { INTERVALS, MAX_CANDLE_LIMIT, isInterval, type Interval } from '@openview/shared'
import type { CandlesQuery } from './types.ts'

export type ParseQueryResult =
  | { ok: true; value: CandlesQuery }
  | { ok: false; message: string }

const SYMBOL_PATTERN = /^[A-Z0-9]{2,20}$/
const DEFAULT_LIMIT = 300
const DEFAULT_INTERVAL: Interval = '15m'

/**
 * Validates and normalizes `GET /api/candles` query parameters. Symbols are
 * upper-cased (users type `btcusdt`), everything else is rejected rather than
 * guessed so the adapter never sees a malformed request.
 */
export function parseCandlesQuery(raw: unknown): ParseQueryResult {
  const query = (raw ?? {}) as Record<string, unknown>

  const symbol = typeof query.symbol === 'string' ? query.symbol.trim().toUpperCase() : ''
  if (!SYMBOL_PATTERN.test(symbol)) {
    return { ok: false, message: 'symbol must be 2-20 letters or digits, e.g. BTCUSDT' }
  }

  const rawInterval = query.interval
  if (rawInterval !== undefined && typeof rawInterval !== 'string') {
    return { ok: false, message: `interval must be one of ${INTERVALS.join(', ')}` }
  }

  const interval = rawInterval ?? DEFAULT_INTERVAL
  if (!isInterval(interval)) {
    return { ok: false, message: `interval must be one of ${INTERVALS.join(', ')}` }
  }

  const limit = parseInteger(query.limit, DEFAULT_LIMIT)
  if (limit === null || limit < 1 || limit > MAX_CANDLE_LIMIT) {
    return { ok: false, message: `limit must be an integer between 1 and ${MAX_CANDLE_LIMIT}` }
  }

  if (query.endTime === undefined || query.endTime === '') {
    return { ok: true, value: { symbol, interval, limit } }
  }

  const endTime = parseInteger(query.endTime, 0)
  if (endTime === null || endTime <= 0) {
    return { ok: false, message: 'endTime must be a positive integer (milliseconds)' }
  }

  return { ok: true, value: { symbol, interval, limit, endTime } }
}

function parseInteger(value: unknown, fallback: number): number | null {
  if (value === undefined) return fallback
  if (typeof value === 'number') return Number.isInteger(value) ? value : null
  if (typeof value !== 'string' || value.trim() === '') return null

  const parsed = Number(value)
  return Number.isInteger(parsed) ? parsed : null
}
