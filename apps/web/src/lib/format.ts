import type { Interval } from '@openview/shared'

const priceFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const compactFormat = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

const largePriceFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})
const normalPriceFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const smallPriceFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 5,
  maximumFractionDigits: 7,
})
const tinyPriceFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 8,
  maximumFractionDigits: 8,
})

const dayFormat = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short' })
const clockFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const INTERVAL_NAMES: Record<Interval, string> = {
  '1m': '1 minute',
  '3m': '3 minutes',
  '5m': '5 minutes',
  '15m': '15 minutes',
  '30m': '30 minutes',
  '1h': '1 hour',
  '2h': '2 hours',
  '4h': '4 hours',
  '1d': '1 day',
  '1w': '1 week',
}

/** Price labels: grouped thousands, two decimals. */
export function formatPrice(value: number): string {
  return priceFormat.format(value)
}

/** Signed absolute move, for the OHLC line: `+65.87`, `-9.75`. */
export function formatSignedPrice(value: number): string {
  // A hair below zero would read as "-0.00".
  const shown = Math.abs(value) < 0.005 ? 0 : value
  return `${shown > 0 ? '+' : ''}${formatPrice(shown)}`
}

/**
 * Watchlist prices across pairs: BTC reads `60,602`, ETH `1,671.36`, DOGE
 * `0.0582877`. A fixed two decimals would turn small caps into `0.00`.
 */
export function formatAdaptive(value: number): string {
  const absolute = Math.abs(value)
  if (absolute >= 1000) return largePriceFormat.format(value)
  if (absolute >= 1) return normalPriceFormat.format(value)
  if (absolute >= 0.001) return smallPriceFormat.format(value)
  if (absolute > 0) return tinyPriceFormat.format(value)
  return formatPrice(0)
}

/** Signed adaptive value for a day change: `+1,284`, `-0.0015724`. */
export function formatSignedAdaptive(value: number): string {
  return `${value > 0 ? '+' : ''}${formatAdaptive(value)}`
}

/** Volume labels: 1.2M, 84.5K. */
export function formatCompact(value: number): string {
  return compactFormat.format(value)
}

/** Signed percentage, e.g. `+2.41%`. */
export function formatPercent(value: number): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(2)}%`
}

/** Spelled-out interval for menus: `15 minutes`. */
export function intervalName(interval: Interval): string {
  return INTERVAL_NAMES[interval]
}

/**
 * Axis label for a timestamp: clock time for intraday spans, calendar date once
 * the visible window covers more than five days.
 */
export function formatAxisTime(time: number, spanMs: number): string {
  return spanMs > 5 * 24 * 60 * 60 * 1000 ? dayFormat.format(time) : clockFormat.format(time)
}

/** Wall clock with seconds, used by the status bar. */
export function formatClock(time: number): string {
  const date = new Date(time)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

/** `UTC`, `UTC+2`, `UTC-5`, `UTC+5:30` from minutes east of UTC. */
export function formatTimezoneOffset(minutesFromUtc: number): string {
  if (minutesFromUtc === 0) return 'UTC'
  const sign = minutesFromUtc > 0 ? '+' : '-'
  const absolute = Math.abs(minutesFromUtc)
  const hours = Math.floor(absolute / 60)
  const minutes = absolute % 60
  return `UTC${sign}${hours}${minutes === 0 ? '' : `:${String(minutes).padStart(2, '0')}`}`
}

/** Time left in the current candle: `mm:ss`, or `h:mm:ss` for long bars. */
export function formatCountdown(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  const seconds = total % 60
  const minutes = Math.floor(total / 60) % 60
  const hours = Math.floor(total / 3600)
  const pad = (value: number) => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}
