import type { ChartType } from './chartTypes'
import { candleWidth, indexToX, priceToY, type PlotRect, type PriceExtent } from './scales'
import type { Candle } from './types'

export interface SeriesInput {
  plot: PlotRect
  candles: readonly Candle[]
  from: number
  to: number
  extent: PriceExtent
  up: string
  down: string
  line: string
  background: string
}

/** Draws the price series in the chosen style, only for the bars in view. */
export function drawSeries(ctx: CanvasRenderingContext2D, type: ChartType, input: SeriesInput): void {
  const { plot, from, to } = input
  // One bar past each edge, so lines run off the plot instead of stopping short.
  const first = Math.max(0, Math.floor(from) - 1)
  const end = Math.min(input.candles.length, Math.ceil(to) + 1)
  if (end <= first) return

  ctx.save()
  ctx.beginPath()
  ctx.rect(plot.x, plot.y, plot.width, plot.height)
  ctx.clip()
  ctx.lineJoin = 'round'

  if (type === 'line' || type === 'line-markers' || type === 'step') drawLine(ctx, type, input, first, end)
  else if (type === 'area' || type === 'hlc-area') drawArea(ctx, type, input, first, end)
  else if (type === 'baseline') drawBaseline(ctx, input, first, end)
  else drawBars(ctx, type, input, first, end)

  ctx.restore()
}

/** Traces one price per bar, continuing the current path when `join` is set. */
function trace(
  ctx: CanvasRenderingContext2D,
  input: SeriesInput,
  first: number,
  end: number,
  price: (candle: Candle) => number,
  options: { step?: boolean; reverse?: boolean; join?: boolean } = {},
): void {
  const { candles, from, to, plot, extent } = input
  let previousY: number | null = null
  for (let k = 0; k < end - first; k += 1) {
    const index = options.reverse ? end - 1 - k : first + k
    const candle = candles[index]
    if (!candle) continue
    const x = indexToX(index, from, to, plot)
    const y = priceToY(price(candle), extent, plot)
    if (previousY === null && !options.join) ctx.moveTo(x, y)
    else {
      if (options.step && previousY !== null) ctx.lineTo(x, previousY)
      ctx.lineTo(x, y)
    }
    previousY = y
  }
}

const close = (candle: Candle) => candle.close

function drawLine(ctx: CanvasRenderingContext2D, type: ChartType, input: SeriesInput, first: number, end: number): void {
  ctx.strokeStyle = input.line
  ctx.lineWidth = 2
  ctx.beginPath()
  trace(ctx, input, first, end, close, { step: type === 'step' })
  ctx.stroke()

  // Markers would merge into a band once bars are only a few pixels apart.
  if (type !== 'line-markers' || input.plot.width / (input.to - input.from) < 7) return
  ctx.fillStyle = input.background
  for (let index = first; index < end; index += 1) {
    const candle = input.candles[index]
    if (!candle) continue
    ctx.beginPath()
    ctx.arc(indexToX(index, input.from, input.to, input.plot), priceToY(candle.close, input.extent, input.plot), 3, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
}

function shade(ctx: CanvasRenderingContext2D, color: string, alpha: number): void {
  ctx.save()
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

/** Closes the current path down to `y`, under the bars `[first, end)`. */
function closeTo(ctx: CanvasRenderingContext2D, input: SeriesInput, first: number, end: number, y: number): void {
  ctx.lineTo(indexToX(end - 1, input.from, input.to, input.plot), y)
  ctx.lineTo(indexToX(first, input.from, input.to, input.plot), y)
  ctx.closePath()
}

function drawArea(ctx: CanvasRenderingContext2D, type: ChartType, input: SeriesInput, first: number, end: number): void {
  const bottom = input.plot.y + input.plot.height
  if (type === 'hlc-area') {
    for (const [edge, color] of [['high', input.up], ['low', input.down]] as const) {
      ctx.beginPath()
      trace(ctx, input, first, end, (c) => c[edge])
      trace(ctx, input, first, end, close, { reverse: true, join: true })
      ctx.closePath()
      shade(ctx, color, 0.16)
      ctx.strokeStyle = color
      ctx.lineWidth = 1
      ctx.beginPath()
      trace(ctx, input, first, end, (c) => c[edge])
      ctx.stroke()
    }
  } else {
    ctx.beginPath()
    trace(ctx, input, first, end, close)
    closeTo(ctx, input, first, end, bottom)
    const gradient = ctx.createLinearGradient(0, input.plot.y, 0, bottom)
    gradient.addColorStop(0, 'rgba(76, 141, 255, 0.34)')
    gradient.addColorStop(1, 'rgba(76, 141, 255, 0)')
    ctx.fillStyle = gradient
    ctx.fill()
  }
  ctx.strokeStyle = input.line
  ctx.lineWidth = 2
  ctx.beginPath()
  trace(ctx, input, first, end, close)
  ctx.stroke()
}

/** Green above and red below the middle of the visible price range. */
function drawBaseline(ctx: CanvasRenderingContext2D, input: SeriesInput, first: number, end: number): void {
  const { plot } = input
  const base = plot.y + plot.height / 2
  for (const [color, top, height] of [
    [input.up, plot.y, base - plot.y],
    [input.down, base, plot.y + plot.height - base],
  ] as const) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(plot.x, top, plot.width, height)
    ctx.clip()
    ctx.beginPath()
    trace(ctx, input, first, end, close)
    closeTo(ctx, input, first, end, base)
    shade(ctx, color, 0.16)
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.beginPath()
    trace(ctx, input, first, end, close)
    ctx.stroke()
    ctx.restore()
  }
  ctx.strokeStyle = '#8a91a0'
  ctx.lineWidth = 1
  ctx.setLineDash([2, 3])
  ctx.beginPath()
  ctx.moveTo(plot.x, base)
  ctx.lineTo(plot.x + plot.width, base)
  ctx.stroke()
}

/** The per-bar styles: candles, hollow, OHLC bars, columns and high-low. */
function drawBars(ctx: CanvasRenderingContext2D, type: ChartType, input: SeriesInput, first: number, end: number): void {
  const { candles, from, to, plot, extent } = input
  const width = Math.max(1, Math.round(candleWidth(plot, to - from)))
  const half = width / 2
  ctx.lineWidth = 1

  for (let index = first; index < end; index += 1) {
    const candle = candles[index]
    if (!candle) continue
    const x = indexToX(index, from, to, plot)
    const openY = priceToY(candle.open, extent, plot)
    const closeY = priceToY(candle.close, extent, plot)
    const highY = priceToY(candle.high, extent, plot)
    const lowY = priceToY(candle.low, extent, plot)
    const rising = candle.close >= candle.open
    const colour = rising ? input.up : input.down
    ctx.strokeStyle = colour
    ctx.fillStyle = colour

    const wickX = Math.round(x) + 0.5
    const left = Math.round(x - half)
    const top = Math.round(Math.min(openY, closeY))
    const height = Math.max(1, Math.round(Math.abs(closeY - openY)))

    if (type === 'columns') {
      ctx.globalAlpha = 0.75
      ctx.fillRect(left, Math.round(closeY), width, Math.max(1, plot.y + plot.height - closeY))
      ctx.globalAlpha = 1
    } else if (type === 'high-low') {
      ctx.fillRect(left, Math.round(highY), width, Math.max(1, Math.round(lowY - highY)))
    } else if (type === 'bars') {
      ctx.lineWidth = Math.max(1, Math.min(3, width / 5))
      ctx.beginPath()
      ctx.moveTo(wickX, highY)
      ctx.lineTo(wickX, lowY)
      ctx.moveTo(wickX - half, openY)
      ctx.lineTo(wickX, openY)
      ctx.moveTo(wickX, closeY)
      ctx.lineTo(wickX + half, closeY)
      ctx.stroke()
    } else {
      ctx.beginPath()
      ctx.moveTo(wickX, highY)
      ctx.lineTo(wickX, lowY)
      ctx.stroke()
      // A hollow body needs room for its outline; below that it is filled.
      if (type === 'hollow' && rising && width > 3) {
        ctx.fillStyle = input.background
        ctx.fillRect(left, top, width, height)
        ctx.strokeRect(left + 0.5, top + 0.5, width - 1, Math.max(1, height - 1))
      } else {
        ctx.fillRect(left, top, width, height)
      }
    }
  }
}
