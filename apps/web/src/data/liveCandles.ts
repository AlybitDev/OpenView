import type { Candle } from '@openview/shared'

/**
 * Merges one live candle into a series: append a new interval, replace the
 * current one, and ignore anything older than the loaded window.
 */
export function applyCandle(candles: readonly Candle[], update: Candle): Candle[] {
  const last = candles[candles.length - 1]
  if (!last) return [update]

  if (update.time > last.time) return [...candles, update]
  if (update.time === last.time) return [...candles.slice(0, -1), update]

  const index = candles.findIndex((candle) => candle.time === update.time)
  if (index === -1) return [...candles]

  const next = [...candles]
  next[index] = update
  return next
}

/** Parses one SSE payload from `/api/stream`; junk is dropped, never thrown. */
export function parseLiveCandle(payload: string): Candle | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    return null
  }

  if (typeof parsed !== 'object' || parsed === null) return null
  const candle = parsed as Record<string, unknown>

  const values = ['time', 'open', 'high', 'low', 'close', 'volume'].map((key) => {
    const value = candle[key]
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  })
  if (values.some((value) => value === null)) return null

  const [time, open, high, low, close, volume] = values
  if (time == null || open == null || high == null || low == null || close == null || volume == null) {
    return null
  }
  return { time, open, high, low, close, volume }
}
