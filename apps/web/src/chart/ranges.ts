import type { Interval } from '@openview/shared'
import type { Candle, Viewport } from './types.ts'

/** Range buttons under the chart, broadest last. */
export const RANGE_PRESETS = ['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'All'] as const

export type RangePreset = (typeof RANGE_PRESETS)[number]

const DAY = 24 * 60 * 60 * 1000

const PRESET_SPAN: Record<Exclude<RangePreset, 'YTD' | 'All'>, number> = {
  '1D': DAY,
  '5D': 5 * DAY,
  '1M': 30 * DAY,
  '3M': 90 * DAY,
  '6M': 180 * DAY,
  '1Y': 365 * DAY,
  '5Y': 5 * 365 * DAY,
}

/**
 * The oldest timestamp a preset needs, measured from the newest candle rather
 * than the wall clock. `null` means the preset has no time cutoff.
 */
export function presetCutoff(preset: RangePreset, newestTime: number): number | null {
  if (preset === 'All') return null
  if (preset === 'YTD') return Date.UTC(new Date(newestTime).getUTCFullYear(), 0, 1)
  return newestTime - PRESET_SPAN[preset]
}

/**
 * Whether the loaded series reaches back to a preset's cutoff. A preset must
 * not stay selected on a series that cannot show the span it names.
 */
export function presetCovered(candles: readonly Candle[], preset: RangePreset): boolean {
  if (candles.length === 0) return false
  if (preset === 'All') return true

  const newest = candles[candles.length - 1]
  const oldest = candles[0]
  if (!newest || !oldest) return false
  const cutoff = presetCutoff(preset, newest.time)
  return cutoff === null || oldest.time <= cutoff
}

/** Whether a reload left too little history for the selected preset. */
export function presetLost(candles: readonly Candle[], preset: RangePreset, loading: boolean): boolean {
  return !loading && candles.length > 0 && !presetCovered(candles, preset)
}

/**
 * Viewport covering a calendar span, anchored on the newest candle rather than
 * the wall clock: on a quiet pair the last bar can be hours old, and "1D" should
 * still show a day of data. Returns `null` when there is nothing to show.
 */
export function rangeForPreset(candles: readonly Candle[], preset: RangePreset): Viewport | null {
  if (candles.length === 0) return null
  if (preset === 'All') return { from: 0, to: candles.length }

  const newest = candles[candles.length - 1]
  if (!newest) return null

  const cutoff = presetCutoff(preset, newest.time)
  if (cutoff === null) return { from: 0, to: candles.length }

  const first = candles.findIndex((candle) => candle.time >= cutoff)
  const from = first === -1 ? 0 : first
  // Always keep at least one bar visible, even if the data is older than the span.
  return { from: Math.min(from, candles.length - 1), to: candles.length }
}

/** The bar size each range is read at, so long spans stay legible and cheap to load. */
export const PRESET_INTERVAL: Record<RangePreset, Interval> = {
  '1D': '1m',
  '5D': '5m',
  '1M': '30m',
  '3M': '1h',
  '6M': '2h',
  YTD: '1d',
  '1Y': '1d',
  '5Y': '1w',
  All: '1w',
}

/**
 * Moves the view to a preset, unless the request was withdrawn while its history
 * loaded. Returns whether the view moved on its behalf.
 */
export function showPreset(
  view: { showFrom(from: number, count: number): void },
  series: readonly Candle[],
  preset: RangePreset,
  withdrawn: AbortSignal,
): boolean {
  if (withdrawn.aborted) return false
  const range = rangeForPreset(series, preset)
  if (range) view.showFrom(range.from, series.length)
  return true
}
