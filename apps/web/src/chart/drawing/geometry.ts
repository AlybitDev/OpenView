import type { PlotRect } from '../scales'
import type { Candle } from '../types'
import type { Point } from './types'

/** Bar spacing in ms. The median of the first gaps ignores exchange outages. */
export function barInterval(candles: readonly Candle[]): number {
  const gaps: number[] = []
  for (let i = 1; i < Math.min(candles.length, 12); i += 1) {
    const current = candles[i]
    const previous = candles[i - 1]
    if (current && previous) gaps.push(current.time - previous.time)
  }
  gaps.sort((a, b) => a - b)
  return gaps[gaps.length >> 1] || 60_000
}

/** Fractional candle index for a time, extrapolating beyond both ends. */
export function timeToIndex(time: number, candles: readonly Candle[]): number {
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (!first || !last) return 0
  const step = barInterval(candles)
  if (time <= first.time) return (time - first.time) / step
  if (time >= last.time) return candles.length - 1 + (time - last.time) / step

  let low = 0
  let high = candles.length - 1
  while (high - low > 1) {
    const mid = (low + high) >> 1
    if ((candles[mid]?.time ?? 0) <= time) low = mid
    else high = mid
  }
  const a = candles[low]?.time ?? 0
  const b = candles[high]?.time ?? a
  return low + (b === a ? 0 : (time - a) / (b - a))
}

/** Inverse of {@link timeToIndex}. */
export function indexToTime(index: number, candles: readonly Candle[]): number {
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (!first || !last) return 0
  const step = barInterval(candles)
  if (index <= 0) return Math.round(first.time + index * step)
  const end = candles.length - 1
  if (index >= end) return Math.round(last.time + (index - end) * step)
  const low = Math.floor(index)
  const a = candles[low]?.time ?? first.time
  const b = candles[low + 1]?.time ?? a
  return Math.round(a + (b - a) * (index - low))
}

export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k })
export const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})
export const mid = (a: Point, b: Point): Point => lerp(a, b, 0.5)
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * The visible part of the line through `a` and `b` (Liang–Barsky), where `tMin`
 * and `tMax` bound it: 0..1 is the segment, ±Infinity is unbounded.
 */
export function clipLine(
  a: Point,
  b: Point,
  tMin: number,
  tMax: number,
  plot: PlotRect,
): [Point, Point] | null {
  const dx = b.x - a.x
  const dy = b.y - a.y
  let low = tMin
  let high = tMax
  const edges: [number, number][] = [
    [-dx, a.x - plot.x],
    [dx, plot.x + plot.width - a.x],
    [-dy, a.y - plot.y],
    [dy, plot.y + plot.height - a.y],
  ]
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null
      continue
    }
    const t = q / p
    if (p < 0) low = Math.max(low, t)
    else high = Math.min(high, t)
  }
  if (low > high || !Number.isFinite(low) || !Number.isFinite(high)) return null
  return [lerp(a, b, low), lerp(a, b, high)]
}

export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  if (length === 0) return distance(point, a)
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length))
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy)
}

export function pointInPolygon(point: Point, polygon: readonly Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i]
    const b = polygon[j]
    if (!a || !b) continue
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

/** Points along an ellipse arc, for shapes the renderer treats as paths. */
export function arc(
  center: Point,
  rx: number,
  ry: number,
  from = 0,
  to = Math.PI * 2,
  rotation = 0,
  steps = 64,
): Point[] {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps
    const x = Math.cos(angle) * rx
    const y = Math.sin(angle) * ry
    return { x: center.x + x * cos - y * sin, y: center.y + x * sin + y * cos }
  })
}

/** Cubic Bezier samples; a quadratic is the case where both controls derive from one. */
export function bezier(a: Point, c1: Point, c2: Point, b: Point, steps = 48): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const u = 1 - t
    return {
      x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
      y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
    }
  })
}
