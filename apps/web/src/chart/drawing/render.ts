import { priceToY, yToPrice, type PlotRect, type PriceExtent } from '../scales'
import type { Candle } from '../types'
import { clipLine, distanceToSegment, pointInPolygon, timeToIndex } from './geometry'
import { loadedImage } from './images'
import { TOOLS } from './registry'
import type { Drawing, Handle, LineStyle, Point, Shape, ToolEnv } from './types'

const DASHES: Record<LineStyle, number[]> = { solid: [], dashed: [7, 5], dotted: [2, 3] }
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'

export interface Frame {
  plot: PlotRect
  extent: PriceExtent
  from: number
  to: number
  candles: readonly Candle[]
  formatPrice: (price: number) => string
}

export function toolEnv(frame: Frame): ToolEnv {
  const { plot, extent, from, to, candles, formatPrice } = frame
  const slot = plot.width / Math.max(1e-9, to - from)
  return {
    plot,
    candles,
    formatPrice,
    x: (index) => plot.x + (index - from + 0.5) * slot,
    y: (price) => priceToY(price, extent, plot),
    price: (y) => yToPrice(y, extent, plot),
    index: (x) => from + (x - plot.x) / slot - 0.5,
  }
}

export function handlesFor(drawing: Drawing, env: ToolEnv): Handle[] {
  return drawing.points.map((point) => {
    const index = timeToIndex(point.time, env.candles)
    return { index, price: point.price, x: env.x(index), y: env.y(point.price) }
  })
}

export function shapesFor(drawing: Drawing, env: ToolEnv): Shape[] {
  const handles = handlesFor(drawing, env)
  const tool = TOOLS[drawing.kind]
  const shapes = tool.shapes(handles, env, drawing)
  // Tools without a text of their own still show the assistant's label.
  const at = handles.at(-1)
  if (!drawing.agent || !drawing.text || tool.text !== undefined || !at) return shapes
  const level = drawing.kind === 'horizontal' || drawing.kind === 'horizontal-ray'
  const x = level ? env.plot.x + env.plot.width - 88 : at.x
  return [...shapes, { type: 'text', text: drawing.text, at: { x, y: at.y - 4 }, align: 'right', baseline: 'bottom' }]
}

/** The horizontal stretch a drawing covers, for wiping it into view. */
export function xSpan(shapes: readonly Shape[], plot: PlotRect): [number, number] {
  let min = Infinity
  let max = -Infinity
  for (const shape of shapes) {
    if (shape.type === 'line' && shape.extend) return [plot.x, plot.x + plot.width]
    const points = shape.type === 'line' || shape.type === 'image' ? [shape.a, shape.b] : shape.type === 'path' ? shape.points : [shape.at]
    for (const point of points) {
      min = Math.min(min, point.x)
      max = Math.max(max, point.x)
    }
  }
  return min <= max ? [Math.max(plot.x, min - 40), Math.min(plot.x + plot.width, max + 40)] : [plot.x, plot.x]
}

export function paintShapes(
  ctx: CanvasRenderingContext2D,
  shapes: readonly Shape[],
  drawing: Drawing,
  plot: PlotRect,
  emphasis: number,
): void {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const shape of shapes) {
    if (shape.type === 'text') {
      paintText(ctx, shape, drawing.color)
      continue
    }
    if (shape.type === 'image') {
      const image = loadedImage(shape.src)
      const { x, y, width, height } = cornerBox(shape.a, shape.b)
      if (image) ctx.drawImage(image, x, y, width, height)
      if (emphasis > 0) {
        ctx.strokeStyle = drawing.color
        ctx.lineWidth = 1
        ctx.setLineDash([])
        ctx.strokeRect(x, y, width, height)
      }
      continue
    }
    const color = shape.color ?? drawing.color
    const width = (shape.width ?? drawing.width) + emphasis
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.setLineDash(DASHES[shape.style ?? drawing.style])

    if (shape.type === 'line') {
      const ends = lineEnds(shape, plot)
      if (!ends) continue
      const [a, b] = ends
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
      if (shape.arrow) paintArrow(ctx, shape.a, shape.b, color, width)
      continue
    }

    const [first, ...rest] = shape.points
    if (!first) continue
    ctx.beginPath()
    ctx.moveTo(first.x, first.y)
    for (const point of rest) ctx.lineTo(point.x, point.y)
    if (shape.closed) ctx.closePath()
    if (shape.fill) {
      ctx.save()
      ctx.globalAlpha = shape.alpha ?? 0.12
      ctx.fillStyle = shape.fill
      ctx.fill()
      ctx.restore()
    }
    if (shape.stroke !== false) {
      ctx.save()
      if (!shape.fill && shape.alpha !== undefined) ctx.globalAlpha = shape.alpha
      ctx.stroke()
      ctx.restore()
    }
  }
  ctx.setLineDash([])
}

const cornerBox = (a: Point, b: Point) => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  width: Math.abs(b.x - a.x),
  height: Math.abs(b.y - a.y),
})

function lineEnds(shape: Extract<Shape, { type: 'line' }>, plot: PlotRect): [Point, Point] | null {
  const min = shape.extend === 'a' || shape.extend === 'both' ? -Infinity : 0
  const max = shape.extend === 'b' || shape.extend === 'both' ? Infinity : 1
  return clipLine(shape.a, shape.b, min, max, plot)
}

function paintArrow(ctx: CanvasRenderingContext2D, a: Point, b: Point, color: string, width: number): void {
  const angle = Math.atan2(b.y - a.y, b.x - a.x)
  const size = 7 + width * 2
  ctx.setLineDash([])
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(b.x, b.y)
  ctx.lineTo(b.x - size * Math.cos(angle - 0.45), b.y - size * Math.sin(angle - 0.45))
  ctx.lineTo(b.x - size * Math.cos(angle + 0.45), b.y - size * Math.sin(angle + 0.45))
  ctx.closePath()
  ctx.fill()
}

/** The box a label occupies, shared by painting and hit testing. */
function textBox(ctx: CanvasRenderingContext2D, shape: Extract<Shape, { type: 'text' }>) {
  const size = shape.size ?? 11
  ctx.font = `${size}px ${FONT}`
  const width = ctx.measureText(shape.text).width + (shape.background ? 12 : 0)
  const height = size + (shape.background ? 8 : 2)
  const x = shape.align === 'right' ? shape.at.x - width : shape.align === 'left' ? shape.at.x : shape.at.x - width / 2
  const y = shape.baseline === 'top' ? shape.at.y : shape.baseline === 'bottom' ? shape.at.y - height : shape.at.y - height / 2
  return { x, y, width, height }
}

function paintText(ctx: CanvasRenderingContext2D, shape: Extract<Shape, { type: 'text' }>, color: string): void {
  if (!shape.text) return
  const box = textBox(ctx, shape)
  if (shape.background) {
    ctx.fillStyle = shape.background
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, box.width, box.height, 4)
    ctx.fill()
  }
  ctx.fillStyle = shape.color ?? color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(shape.text, box.x + box.width / 2, box.y + box.height / 2 + 0.5)
}

/** Whether a pointer touches any shape of a drawing. */
export function hitShapes(
  ctx: CanvasRenderingContext2D,
  shapes: readonly Shape[],
  point: Point,
  plot: PlotRect,
  slop: number,
): boolean {
  return shapes.some((shape) => {
    if (shape.type === 'text') {
      if (!shape.text) return false
      const box = textBox(ctx, shape)
      return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height
    }
    if (shape.type === 'image') {
      const { x, y, width, height } = cornerBox(shape.a, shape.b)
      return point.x >= x && point.x <= x + width && point.y >= y && point.y <= y + height
    }
    if (shape.type === 'line') {
      const ends = lineEnds(shape, plot)
      return ends !== null && distanceToSegment(point, ends[0], ends[1]) <= slop
    }
    const reach = slop + (shape.width ?? 0) / 2
    if (shape.fill && pointInPolygon(point, shape.points)) return true
    if (shape.stroke === false) return false
    return shape.points.some((a, i) => {
      const b = shape.points[i + 1] ?? (shape.closed ? shape.points[0] : undefined)
      return b !== undefined && distanceToSegment(point, a, b) <= reach
    })
  })
}
