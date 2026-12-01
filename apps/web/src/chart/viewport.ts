import { clamp } from './scales.ts'
import type { Viewport } from './types.ts'

/** Number of candles the viewport covers. */
export function visibleBars(viewport: Viewport): number {
  return Math.max(0, viewport.to - viewport.from)
}

/**
 * Slides the window by `deltaBars` without changing its size, keeping it inside
 * `[0, total)`.
 */
export function panViewport(viewport: Viewport, deltaBars: number, total: number): Viewport {
  if (total <= 0) return { from: 0, to: 0 }

  // A window larger than the series cannot both keep its size and stay inside
  // the data: shrinking it is the only option that satisfies the contract.
  const count = Math.min(visibleBars(viewport), total)
  if (count <= 0) return { from: 0, to: 0 }

  const maxFrom = Math.max(0, total - count)
  const from = clamp(Math.round(viewport.from + deltaBars), 0, maxFrom)
  return { from, to: from + count }
}

/**
 * Zooms to `count * factor` bars, anchored on `anchor` (a candle index) so the
 * bar under the pointer stays under the pointer. `factor < 1` zooms in.
 */
export function zoomViewport(
  viewport: Viewport,
  factor: number,
  anchor: number,
  total: number,
  minBars = 20,
): Viewport {
  const count = visibleBars(viewport)
  if (count <= 0) return viewport
  const ratio = clamp((anchor - viewport.from) / count, 0, 1)
  return zoomViewportAround(viewport, factor, anchor, ratio, total, minBars)
}

/**
 * Like {@link zoomViewport}, but places `anchor` at `anchorRatio` (0 = left
 * edge, 1 = right edge) of the next window. A pinch uses this so the candle
 * grabbed at the start keeps following the fingers as their midpoint moves.
 */
export function zoomViewportAround(
  viewport: Viewport,
  factor: number,
  anchor: number,
  anchorRatio: number,
  total: number,
  minBars = 20,
): Viewport {
  const count = visibleBars(viewport)
  if (count <= 0 || total <= 0 || !Number.isFinite(factor) || factor <= 0) return viewport

  const lower = Math.min(Math.max(1, minBars), total)
  const nextCount = clamp(Math.round(count * factor), lower, total)

  const ratio = clamp(anchorRatio, 0, 1)
  const maxFrom = Math.max(0, total - nextCount)
  const from = clamp(Math.round(anchor - ratio * nextCount), 0, maxFrom)
  return { from, to: from + nextCount }
}

/** Pixels of horizontal time-axis drag that double or halve the visible bars. */
const AXIS_DOUBLE_PIXELS = 160

/**
 * Zoom factor for a horizontal drag on the time axis. Dragging right widens the
 * visible range (zoom out, factor > 1); dragging left tightens it (zoom in,
 * factor < 1). The axis behaves like a rubber band: pulling it away from the
 * chart shows more time.
 */
export function timeAxisZoomFactor(deltaX: number): number {
  return Math.exp((deltaX * Math.LN2) / AXIS_DOUBLE_PIXELS)
}

/** The last `bars` candles, clamped to the data. */
export function tailViewport(total: number, bars: number): Viewport {
  if (total <= 0) return { from: 0, to: 0 }
  const count = clamp(Math.round(bars), 1, total)
  return { from: total - count, to: total }
}

/**
 * Zoom factor for a two-finger pinch. Spreading the fingers (a growing
 * distance) must zoom in, and `zoomViewport` zooms in with `factor < 1`, so the
 * factor is the starting distance divided by the current one.
 */
export function pinchFactor(startDistance: number, distance: number): number {
  if (
    !Number.isFinite(startDistance) ||
    !Number.isFinite(distance) ||
    startDistance <= 0 ||
    distance <= 0
  ) {
    return 1
  }
  return startDistance / distance
}
