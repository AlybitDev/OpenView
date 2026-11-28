import type { Candle } from './types'
import { candleWidth, clamp, indexToX, priceToY, yToPrice, type PlotRect, type PriceExtent } from './scales'
import { formatPrice } from '../lib/format'

export interface ChartTheme {
  background: string
  grid: string
  border: string
  label: string
  labelBackground: string
  up: string
  down: string
  crosshair: string
  text: string
}

export const darkTheme: ChartTheme = {
  background: '#0d1117',
  grid: 'rgba(139, 148, 158, 0.14)',
  border: 'rgba(139, 148, 158, 0.3)',
  label: '#e6edf3',
  labelBackground: '#30363d',
  up: '#26a69a',
  down: '#ef5350',
  crosshair: 'rgba(230, 237, 243, 0.45)',
  text: '#8b949e',
}

export interface OverlaySeries {
  id: string
  label: string
  color: string
  /** One value per candle; `null` where the indicator is not defined yet. */
  values: readonly (number | null)[]
}

export interface RenderInput {
  width: number
  height: number
  plot: PlotRect
  candles: readonly Candle[]
  from: number
  to: number
  extent: PriceExtent
  priceTicks: readonly number[]
  /** Formats a candle timestamp for the time axis. */
  timeLabel: (time: number) => string
  /** Indicator lines drawn above the candles. */
  overlays?: readonly OverlaySeries[]
  /** Pointer position in CSS pixels, or null when the pointer is outside the plot. */
  hover: { x: number; y: number } | null
  theme: ChartTheme
}

const AXIS_FONT = '11px ui-monospace, SFMono-Regular, Menlo, monospace'

/**
 * Draws one frame. Framework-free and allocation-light: call it from a
 * requestAnimationFrame callback, passing state rather than reading the DOM.
 */
export function renderChart(ctx: CanvasRenderingContext2D, input: RenderInput): void {
  const {
    width,
    height,
    plot,
    candles,
    from,
    to,
    extent,
    priceTicks,
    overlays = [],
    timeLabel,
    hover,
    theme,
  } = input

  ctx.save()
  ctx.fillStyle = theme.background
  ctx.fillRect(0, 0, width, height)
  ctx.font = AXIS_FONT
  ctx.lineWidth = 1

  drawPriceGrid(ctx, plot, extent, priceTicks, theme)
  drawTimeAxis(ctx, plot, candles, from, to, timeLabel, theme)
  drawCandles(ctx, plot, candles, from, to, extent, theme)
  if (overlays.length > 0) drawOverlays(ctx, plot, overlays, extent, from, to)
  drawAxisBorder(ctx, plot, theme)
  if (hover) drawCrosshair(ctx, width, plot, extent, hover, theme)

  ctx.restore()
}

function drawPriceGrid(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  extent: PriceExtent,
  ticks: readonly number[],
  theme: ChartTheme,
): void {
  ctx.strokeStyle = theme.grid
  ctx.beginPath()
  for (const price of ticks) {
    const y = Math.round(priceToY(price, extent, plot)) + 0.5
    ctx.moveTo(plot.x, y)
    ctx.lineTo(plot.x + plot.width, y)
  }
  ctx.stroke()

  ctx.fillStyle = theme.text
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  for (const price of ticks) {
    const y = priceToY(price, extent, plot)
    ctx.fillText(formatPrice(price), plot.x + plot.width + 8, y)
  }
}

function drawTimeAxis(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  candles: readonly Candle[],
  from: number,
  to: number,
  timeLabel: (time: number) => string,
  theme: ChartTheme,
): void {
  const count = to - from
  const step = Math.max(1, Math.ceil(count / 6))

  ctx.strokeStyle = theme.grid
  ctx.beginPath()
  for (let index = from; index < to; index += step) {
    const x = Math.round(indexToX(index, from, to, plot)) + 0.5
    ctx.moveTo(x, plot.y)
    ctx.lineTo(x, plot.y + plot.height)
  }
  ctx.stroke()

  ctx.fillStyle = theme.text
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'

  // Labels are skipped when they would clip on the plot edges or repeat the
  // previous one (daily labels on intraday bars repeat for hours at a time).
  const edge = 24
  let previous = ''
  for (let index = from; index < to; index += step) {
    const candle = candles[index]
    if (!candle) continue

    const x = indexToX(index, from, to, plot)
    if (x < plot.x + edge || x > plot.x + plot.width - edge) continue

    const label = timeLabel(candle.time)
    if (label === previous) continue
    previous = label
    ctx.fillText(label, x, plot.y + plot.height + 7)
  }
}

function drawCandles(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  candles: readonly Candle[],
  from: number,
  to: number,
  extent: PriceExtent,
  theme: ChartTheme,
): void {
  const bodyWidth = candleWidth(plot, to - from)

  for (let index = from; index < to; index += 1) {
    const candle = candles[index]
    if (!candle) continue

    const x = indexToX(index, from, to, plot)
    const openY = priceToY(candle.open, extent, plot)
    const closeY = priceToY(candle.close, extent, plot)
    const highY = priceToY(candle.high, extent, plot)
    const lowY = priceToY(candle.low, extent, plot)

    const colour = candle.close >= candle.open ? theme.up : theme.down
    ctx.strokeStyle = colour
    ctx.fillStyle = colour

    const wickX = Math.round(x) + 0.5
    ctx.beginPath()
    ctx.moveTo(wickX, highY)
    ctx.lineTo(wickX, lowY)
    ctx.stroke()

    const bodyTop = Math.round(Math.min(openY, closeY))
    const bodyHeight = Math.max(1, Math.round(Math.abs(closeY - openY)))
    ctx.fillRect(Math.round(x - bodyWidth / 2), bodyTop, Math.max(1, Math.round(bodyWidth)), bodyHeight)
  }
}

function drawOverlays(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  overlays: readonly OverlaySeries[],
  extent: PriceExtent,
  from: number,
  to: number,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(plot.x, plot.y, plot.width, plot.height)
  ctx.clip()
  ctx.lineWidth = 1.5
  ctx.lineJoin = 'round'

  for (const overlay of overlays) {
    ctx.strokeStyle = overlay.color
    ctx.beginPath()

    let started = false
    for (let index = from; index < to; index += 1) {
      const value = overlay.values[index]
      if (value === null || value === undefined) {
        started = false
        continue
      }
      const x = indexToX(index, from, to, plot)
      const y = priceToY(value, extent, plot)
      if (started) {
        ctx.lineTo(x, y)
      } else {
        ctx.moveTo(x, y)
        started = true
      }
    }
    ctx.stroke()
  }

  ctx.restore()
}

function drawAxisBorder(ctx: CanvasRenderingContext2D, plot: PlotRect, theme: ChartTheme): void {
  ctx.strokeStyle = theme.border
  ctx.beginPath()
  const right = Math.round(plot.x + plot.width) + 0.5
  const bottom = Math.round(plot.y + plot.height) + 0.5
  ctx.moveTo(right, plot.y)
  ctx.lineTo(right, plot.y + plot.height)
  ctx.moveTo(plot.x, bottom)
  ctx.lineTo(plot.x + plot.width, bottom)
  ctx.stroke()
}

function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  plot: PlotRect,
  extent: PriceExtent,
  hover: { x: number; y: number },
  theme: ChartTheme,
): void {
  const x = Math.round(hover.x) + 0.5
  const y = Math.round(hover.y) + 0.5

  ctx.save()
  ctx.strokeStyle = theme.crosshair
  ctx.setLineDash([4, 4])
  ctx.beginPath()
  ctx.moveTo(plot.x, y)
  ctx.lineTo(plot.x + plot.width, y)
  ctx.moveTo(x, plot.y)
  ctx.lineTo(x, plot.y + plot.height)
  ctx.stroke()
  ctx.restore()

  // Price chip in the right-hand gutter, clamped inside the plot vertically.
  const price = clamp(yToPrice(y, extent, plot), extent.min, extent.max)
  const label = formatPrice(price)
  const chipWidth = Math.max(0, canvasWidth - (plot.x + plot.width))
  const chipHeight = 18
  const chipTop = Math.min(Math.max(plot.y, y - chipHeight / 2), plot.y + plot.height - chipHeight)

  ctx.fillStyle = theme.labelBackground
  ctx.fillRect(plot.x + plot.width, chipTop, chipWidth, chipHeight)
  ctx.fillStyle = theme.label
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, plot.x + plot.width + 8, chipTop + chipHeight / 2 + 0.5)
}
