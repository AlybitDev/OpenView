import { indexToX, priceToY, yToPrice, type PlotRect, type PriceExtent } from './scales'

/** An anchor in data space: a candle index and a price. */
export interface DrawingPoint {
  index: number
  price: number
}

export type DrawingKind = 'trendline' | 'horizontal'

export interface Drawing {
  id: string
  kind: DrawingKind
  /** trendline: [start, end]; horizontal: [anchor] */
  points: DrawingPoint[]
  color: string
}

/** Everything needed to convert between data space and pixels. */
export interface DrawingContext {
  plot: PlotRect
  extent: PriceExtent
  from: number
  to: number
}

export interface ScreenPoint {
  x: number
  y: number
}

export function drawingToScreen(point: DrawingPoint, context: DrawingContext): ScreenPoint {
  return {
    x: indexToX(point.index, context.from, context.to, context.plot),
    y: priceToY(point.price, context.extent, context.plot),
  }
}

export function screenToDrawing(x: number, y: number, context: DrawingContext): DrawingPoint {
  const count = Math.max(1, context.to - context.from)
  const slot = context.plot.width / count
  const index = context.from + (x - context.plot.x) / slot - 0.5
  return { index: Math.round(index), price: yToPrice(y, context.extent, context.plot) }
}

/** True when `point` is within `tolerance` pixels of the drawing. */
export function hitTest(
  drawing: Drawing,
  point: ScreenPoint,
  context: DrawingContext,
  tolerance = 6,
): boolean {
  if (drawing.kind === 'horizontal') {
    const anchor = drawing.points[0]
    if (!anchor) return false
    const y = drawingToScreen(anchor, context).y
    return Math.abs(point.y - y) <= tolerance
  }

  const [start, end] = drawing.points
  if (!start || !end) return false

  const a = drawingToScreen(start, context)
  const b = drawingToScreen(end, context)
  return distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance
}

/** Index of the anchor within `tolerance` of `point`, or -1. */
export function hitTestAnchor(
  drawing: Drawing,
  point: ScreenPoint,
  context: DrawingContext,
  tolerance = 8,
): number {
  for (let i = 0; i < drawing.points.length; i += 1) {
    const anchor = drawing.points[i]
    if (!anchor) continue
    const screen = drawingToScreen(anchor, context)
    if (Math.hypot(screen.x - point.x, screen.y - point.y) <= tolerance) return i
  }
  return -1
}

export function translateDrawing(
  drawing: Drawing,
  deltaIndex: number,
  deltaPrice: number,
): Drawing {
  return {
    ...drawing,
    points: drawing.points.map((point) => ({
      index: point.index + deltaIndex,
      price: point.price + deltaPrice,
    })),
  }
}

export function moveAnchor(
  drawing: Drawing,
  anchorIndex: number,
  point: DrawingPoint,
): Drawing {
  return {
    ...drawing,
    points: drawing.points.map((current, index) => (index === anchorIndex ? point : current)),
  }
}

export function removeDrawing(drawings: readonly Drawing[], id: string): Drawing[] {
  return drawings.filter((drawing) => drawing.id !== id)
}

export function createDrawing(
  kind: DrawingKind,
  points: DrawingPoint[],
  options: { id: string; color: string },
): Drawing {
  return { id: options.id, kind, points, color: options.color }
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return Math.hypot(px - ax, py - ay)

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}
