import type { Interval } from '@openview/shared'
import type { Drawing, DrawingKind } from '../chart/drawings'
import type { OverlaySeries } from '../chart/render'

export type ChartObjectKind = 'series' | 'volume' | 'indicator' | 'drawing'

export interface ChartObject {
  id: string
  kind: ChartObjectKind
  label: string
  color?: string
  /** Set for drawing rows, so the panel can delete that object. */
  drawingId?: string
  drawingKind?: DrawingKind
}

const DRAWING_LABELS: Record<DrawingKind, string> = {
  trendline: 'Trend line',
  horizontal: 'Horizontal line',
  'horizontal-ray': 'Horizontal ray',
  vertical: 'Vertical line',
  ray: 'Ray',
  extended: 'Extended line',
  angle: 'Trend angle',
  crossline: 'Crossline',
  rectangle: 'Rectangle',
  fibonacci: 'Fib retracement',
  'parallel-channel': 'Parallel channel',
  'flat-top-bottom': 'Flat top/bottom',
  'disjoint-channel': 'Disjoint channel',
  pitchfork: 'Pitchfork',
  'schiff-pitchfork': 'Schiff pitchfork',
  'regression-trend': 'Regression trend',
}

export function drawingLabel(kind: DrawingKind): string {
  return DRAWING_LABELS[kind]
}

export interface ChartObjectsInput {
  symbol: string
  interval: Interval
  base: string
  exchangeLabel: string
  overlays: readonly Pick<OverlaySeries, 'id' | 'label' | 'color'>[]
  drawings: readonly Drawing[]
}

/**
 * The rows of the Object tree: the price series, volume, each active overlay
 * and each drawing. Ordered the way the panel presents them.
 */
export function chartObjects(input: ChartObjectsInput): ChartObject[] {
  const objects: ChartObject[] = [
    {
      id: 'series',
      kind: 'series',
      label: `${input.symbol} · ${input.exchangeLabel}, ${input.interval}`,
    },
    {
      id: 'volume',
      kind: 'volume',
      label: `Vol · ${input.base}`,
    },
  ]

  for (const overlay of input.overlays) {
    objects.push({
      id: `indicator-${overlay.id}`,
      kind: 'indicator',
      label: overlay.label,
      color: overlay.color,
    })
  }

  for (const drawing of input.drawings) {
    objects.push({
      id: `drawing-${drawing.id}`,
      kind: 'drawing',
      label: drawingLabel(drawing.kind),
      color: drawing.color,
      drawingId: drawing.id,
      drawingKind: drawing.kind,
    })
  }

  return objects
}
