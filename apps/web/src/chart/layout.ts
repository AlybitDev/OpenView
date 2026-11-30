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

/** Height of each study pane relative to the main chart. */
export const STUDY_PANE_WEIGHT = 0.26

export interface StudyLayout {
  /** Price area: candles and drawing tools live here. */
  main: PlotRect
  /** Lower panes, top to bottom. */
  studies: PlotRect[]
}

/**
 * Split the plot into the main price pane and one lower pane per study. A chart
 * without studies gets the whole plot; the last pane absorbs rounding so the
 * stack always ends on the bottom edge.
 */
export function studyLayout(plot: PlotRect, studyCount: number): StudyLayout {
  const weights = [1, ...Array.from({ length: Math.max(0, studyCount) }, () => STUDY_PANE_WEIGHT)]
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const panes: PlotRect[] = []

  let y = plot.y
  for (let index = 0; index < weights.length; index += 1) {
    const last = index === weights.length - 1
    const height = last
      ? plot.y + plot.height - y
      : Math.round((plot.height * (weights[index] ?? 0)) / total)
    panes.push({ x: plot.x, y, width: plot.width, height })
    y += height
  }

  const [main, ...studies] = panes
  return { main: main ?? plot, studies }
}
