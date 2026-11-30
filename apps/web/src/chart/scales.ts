import type { Candle } from './types'

/** A rectangle in CSS pixels, with the origin at the canvas top-left. */
export interface PlotRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PriceExtent {
  min: number
  max: number
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Map a value from `[domainMin, domainMax]` onto `[rangeMin, rangeMax]`.
 * A zero-width domain collapses to the middle of the range instead of dividing by zero.
 */
export function linearScale(
  domainMin: number,
  domainMax: number,
  rangeMin: number,
  rangeMax: number,
): (value: number) => number {
  const span = domainMax - domainMin
  if (span === 0) {
    const middle = (rangeMin + rangeMax) / 2
    return () => middle
  }
  const factor = (rangeMax - rangeMin) / span
  return (value) => rangeMin + (value - domainMin) * factor
}

/** Prices grow upwards, pixels grow downwards. Allocation-free: called per candle per frame. */
export function priceToY(price: number, extent: PriceExtent, plot: PlotRect): number {
  const span = extent.max - extent.min
  if (span === 0) return plot.y + plot.height / 2
  return plot.y + (1 - (price - extent.min) / span) * plot.height
}

/** Inverse of {@link priceToY}. */
export function yToPrice(y: number, extent: PriceExtent, plot: PlotRect): number {
  const span = extent.max - extent.min
  if (span === 0) return extent.min
  return extent.min + (1 - (y - plot.y) / plot.height) * span
}

/** Horizontal centre of the candle at index `index`, given the visible window `[from, to)`. */
export function indexToX(index: number, from: number, to: number, plot: PlotRect): number {
  const count = to - from
  if (count <= 0) return plot.x
  const slot = plot.width / count
  return plot.x + (index - from + 0.5) * slot
}

/** Inverse of {@link indexToX}: nearest visible candle index for a pixel position. */
export function xToIndex(x: number, from: number, to: number, plot: PlotRect): number {
  const count = to - from
  if (count <= 0) return from
  const slot = plot.width / count
  const index = Math.floor((x - plot.x) / slot) + from
  return clamp(index, from, to - 1)
}

/** Body width in pixels: 70% of the slot, capped so few candles stay readable. */
export function candleWidth(plot: PlotRect, count: number): number {
  if (count <= 0) return 0
  return Math.min(24, Math.max(1, (plot.width / count) * 0.7))
}

/** Clamp a viewport to the available data. */
export function visibleRange(total: number, viewport: { from: number; to: number }): {
  from: number
  to: number
} {
  const from = clamp(Math.floor(viewport.from), 0, Math.max(0, total))
  const to = clamp(Math.ceil(viewport.to), from, total)
  return { from, to }
}

/** High/low range of the given candles, padded so wicks never touch the plot edges. */
export function priceExtent(candles: readonly Candle[], padding = 0.08): PriceExtent {
  if (candles.length === 0) {
    return { min: 0, max: 1 }
  }

  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  for (const candle of candles) {
    if (candle.low < min) min = candle.low
    if (candle.high > max) max = candle.high
  }

  if (min === max) {
    const pad = min === 0 ? 1 : Math.abs(min) * 0.01
    return { min: min - pad, max: max + pad }
  }

  const pad = (max - min) * padding
  return { min: min - pad, max: max + pad }
}

/**
 * How far the price axis can be scaled away from the auto-fit range. `1` is the
 * range that exactly fits the visible candles; larger values zoom in.
 */
export const MIN_PRICE_ZOOM = 0.25
export const MAX_PRICE_ZOOM = 4

export function clampPriceZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1
  return clamp(zoom, MIN_PRICE_ZOOM, MAX_PRICE_ZOOM)
}

/**
 * Scales a price extent around its midpoint. `zoom > 1` shows a narrower price
 * range (zoom in vertically); `zoom < 1` shows more of it.
 */
export function scalePriceExtent(extent: PriceExtent, zoom: number): PriceExtent {
  const value = clampPriceZoom(zoom)
  if (value === 1) return extent

  const center = (extent.min + extent.max) / 2
  const half = (extent.max - extent.min) / 2 / value
  return { min: center - half, max: center + half }
}

/**
 * Round price-axis ticks: human steps (1, 2, 5 × 10ⁿ) covering `[min, max]`.
 * Returns at most `target + 1` values, ascending.
 */export function niceTicks(min: number, max: number, target = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return []
  if (min === max) return [min]

  const raw = (max - min) / Math.max(1, target)
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const normalised = raw / magnitude
  const step = (normalised <= 1 ? 1 : normalised <= 2 ? 2 : normalised <= 5 ? 5 : 10) * magnitude

  const ticks: number[] = []
  const first = Math.ceil(min / step)
  const last = Math.floor(max / step)
  const total = last - first + 1
  if (!Number.isFinite(total) || total <= 0) return []

  // Bounded by count, not by incrementing the index: for near-equal ranges the
  // index exceeds 2^53 and `i += 1` would never advance. Rounding can also map
  // two indices onto the same tick, so only strictly increasing values are kept.
  const limit = Math.min(total, Math.max(1, target + 1))
  for (let k = 0; k < limit; k += 1) {
    const tick = (first + k) * step
    if (ticks.length === 0 || tick > ticks[ticks.length - 1]) {
      ticks.push(tick)
    }
  }
  return ticks
}
