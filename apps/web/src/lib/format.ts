import type { Interval } from '@openview/shared'

const priceFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const compactFormat = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' })
const clockFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const INTERVAL_NAMES: Record<Interval, string> = {
  '1m': '1 minute',
  '5m': '5 minutes',
  '15m': '15 minutes',
  '1h': '1 hour',
  '4h': '4 hours',
  '1d': '1 day',
}

/** Price labels: grouped thousands, two decimals. */
export function formatPrice(value: number): string {
  return priceFormat.format(value)
}

/** Signed absolute move, for the OHLC line: `+65.87`, `-9.75`. */
export function formatSignedPrice(value: number): string {
  return `${value > 0 ? '+' : ''}${formatPrice(value)}`
}

/** Volume labels: 1.2M, 84.5K. */
export function formatCompact(value: number): string {
  return compactFormat.format(value)
}

/** Spelled-out interval for menus: `15 minutes`. */
export function intervalName(interval: Interval): string {
  return INTERVAL_NAMES[interval]
}

/** Signed percentage, e.g. `+2.41%`. */
export function formatPercent(value: number): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}

/**
 * Axis label for a timestamp: clock time for intraday spans, calendar date once
 * the visible window covers more than five days.
 */
export function formatAxisTime(time: number, spanMs: number): string {
  return spanMs > 5 * 24 * 60 * 60 * 1000 ? dayFormat.format(time) : clockFormat.format(time)
}
