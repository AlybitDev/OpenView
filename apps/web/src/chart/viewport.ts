import { clamp } from './scales.ts'

/**
 * The time window, kept relative to the newest bar so live bars and prepended
 * history never move it by accident. Both values are fractional: zooming and
 * panning are continuous, never snapped to whole candles.
 */
export interface View {
  /** Bar slots across the plot. */
  bars: number
  /** Right edge measured from the end of the series; positive is empty future. */
  offset: number
}

export const DEFAULT_VIEW: View = { bars: 140, offset: 10 }
export const MIN_BARS = 8
/** Only a guard against runaway zoom; loaded history always fits below it. */
export const MAX_BARS = 200_000

/** Keeps at least a few real bars on screen whatever the user did. */
export function clampView(view: View, total: number): View {
  const bars = clamp(view.bars, MIN_BARS, Math.min(MAX_BARS, Math.max(MIN_BARS, total * 1.5)))
  const keep = Math.min(4, total)
  return { bars, offset: clamp(view.offset, keep - total, bars - keep) }
}

/** The half-open index window `[from, to)` a view covers. */
export function viewWindow(view: View, total: number): { from: number; to: number } {
  const to = total + view.offset
  return { from: to - view.bars, to }
}

/** Positive `deltaBars` moves the window into the future. */
export function panView(view: View, deltaBars: number, total: number): View {
  return clampView({ bars: view.bars, offset: view.offset + deltaBars }, total)
}

/**
 * Scales the bar count, keeping the bar at `anchorRatio` (0 left edge, 1 right
 * edge) exactly where it is on screen.
 */
export function zoomView(view: View, factor: number, anchorRatio: number, total: number): View {
  if (!Number.isFinite(factor) || factor <= 0) return view
  const bars = clampView({ bars: view.bars * factor, offset: view.offset }, total).bars
  const shift = (view.bars - bars) * (1 - clamp(anchorRatio, 0, 1))
  return clampView({ bars, offset: view.offset - shift }, total)
}
