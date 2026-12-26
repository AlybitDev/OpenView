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
  /** Map prices logarithmically; ignored unless the whole range is positive. */
  log?: boolean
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
  if (extent.log && extent.min > 0 && price > 0) {
    return plot.y + (1 - Math.log(price / extent.min) / Math.log(extent.max / extent.min)) * plot.height
  }
  return plot.y + (1 - (price - extent.min) / span) * plot.height
}

/** Inverse of {@link priceToY}. */
export function yToPrice(y: number, extent: PriceExtent, plot: PlotRect): number {
  const span = extent.max - extent.min
  if (span === 0) return extent.min
  if (extent.log && extent.min > 0) {
    return extent.min * (extent.max / extent.min) ** (1 - (y - plot.y) / plot.height)
  }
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
