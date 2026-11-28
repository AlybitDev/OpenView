import type { PlotRect } from './scales'

export interface ChartInsets {
  top: number
  right: number
  bottom: number
  left: number
}

/** Room for the time axis (bottom) and the price axis (right). */
export const DEFAULT_INSETS: ChartInsets = { top: 12, right: 76, bottom: 26, left: 12 }

/**
 * Interior drawing area: the canvas minus the axis gutters. Clamped to zero so
 * a collapsing layout never yields negative sizes.
 */
export function plotRect(
  width: number,
  height: number,
  insets: ChartInsets = DEFAULT_INSETS,
): PlotRect {
  return {
    x: insets.left,
    y: insets.top,
    width: Math.max(0, width - insets.left - insets.right),
    height: Math.max(0, height - insets.top - insets.bottom),
  }
}
