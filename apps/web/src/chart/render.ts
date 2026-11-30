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
  background: '#0e1116',
  grid: 'rgba(138, 145, 160, 0.1)',
  border: '#222835',
  label: '#d9dde5',
  labelBackground: '#262c38',
  up: '#2ebd85',
  down: '#f6465d',
  crosshair: 'rgba(217, 221, 229, 0.35)',
  text: '#8a91a0',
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
  /** Time left in the current candle, drawn under the live price tag. */
  countdown?: string
  theme: ChartTheme
}

const AXIS_FONT = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
const TAG_FONT = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'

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
    countdown,
    theme,
  } = input

  ctx.save()
  ctx.fillStyle = theme.background
  ctx.fillRect(0, 0, width, height)
  ctx.font = AXIS_FONT
  ctx.lineWidth = 1

  drawPriceGrid(ctx, plot, extent, priceTicks, theme)
  drawTimeAxis(ctx, plot, candles, from, to, timeLabel, theme)
  drawVolume(ctx, plot, candles, from, to, theme)
  drawCandles(ctx, plot, candles, from, to, extent, theme)
  if (overlays.length > 0) drawOverlays(ctx, plot, overlays, extent, from, to)
  drawAxisBorder(ctx, plot, theme)
  if (lastCloseVisible(from, to, candles.length)) {
    drawLastPrice(ctx, width, plot, candles, extent, countdown, theme)
  }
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

  // Day boundaries separate sessions more strongly than the regular grid.
  const boundaries = dayBoundaries(candles, from, to, plot)
  if (boundaries.length > 0) {
    ctx.strokeStyle = theme.border
    ctx.beginPath()
    for (const boundary of boundaries) {
      const x = Math.round(boundary) + 0.5
      ctx.moveTo(x, plot.y)
      ctx.lineTo(x, plot.y + plot.height)
    }
    ctx.stroke()
  }

  ctx.fillStyle = theme.text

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

/** One volume bar in screen space, computed independently of the canvas. */
export interface VolumeBar {
  x: number
  y: number
  width: number
  height: number
  up: boolean
}

/**
 * Bar geometry for the volume pane. The tallest visible bar fills the pane, so
 * the pane never needs a second axis; direction comes from the candle body.
 */
export function volumeBars(
  candles: readonly Candle[],
  from: number,
  to: number,
  plot: PlotRect,
  paneHeight: number,
): VolumeBar[] {
  let max = 0
  for (let index = from; index < to; index += 1) {
    const volume = candles[index]?.volume ?? 0
    if (volume > max) max = volume
  }
  if (max <= 0) return []

  const baseline = plot.y + plot.height
  const slot = plot.width / Math.max(1, to - from)
  const width = Math.max(1, Math.round(Math.min(6, slot * 0.62)))
  const bars: VolumeBar[] = []

  for (let index = from; index < to; index += 1) {
    const candle = candles[index]
    if (!candle) continue
    const height = Math.max(1, Math.round((candle.volume / max) * (paneHeight - 2)))
    bars.push({
      x: Math.round(indexToX(index, from, to, plot) - width / 2),
      y: baseline - height,
      width,
      height,
      up: candle.close >= candle.open,
    })
  }

  return bars
}

/** True when the newest candle is inside the drawn window. */
export function lastCloseVisible(from: number, to: number, total: number): boolean {
  const last = total - 1
  return total > 0 && last >= from && last < to
}

/** Local midnights in the window, as x positions, for the stronger day lines. */
export function dayBoundaries(
  candles: readonly Candle[],
  from: number,
  to: number,
  plot: PlotRect,
): number[] {
  const xs: number[] = []
  let previousDay = -1

  for (let index = from; index < to; index += 1) {
    const candle = candles[index]
    if (!candle) continue
    const date = new Date(candle.time)
    const day = date.getFullYear() * 10_000 + date.getMonth() * 100 + date.getDate()
    if (previousDay !== -1 && day !== previousDay) {
      xs.push(indexToX(index, from, to, plot))
    }
    previousDay = day
  }

  return xs
}

function drawVolume(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  candles: readonly Candle[],
  from: number,
  to: number,
  theme: ChartTheme,
): void {
  const paneHeight = Math.round(plot.height * 0.16)
  if (paneHeight < 8) return

  const bars = volumeBars(candles, from, to, plot, paneHeight)
  if (bars.length === 0) return

  ctx.save()
  ctx.globalAlpha = 0.45
  for (const bar of bars) {
    ctx.fillStyle = bar.up ? theme.up : theme.down
    ctx.fillRect(bar.x, bar.y, bar.width, bar.height)
  }
  ctx.restore()

  ctx.strokeStyle = theme.grid
  ctx.beginPath()
  const y = Math.round(plot.y + plot.height - paneHeight) + 0.5
  ctx.moveTo(plot.x, y)
  ctx.lineTo(plot.x + plot.width, y)
  ctx.stroke()
}

function drawLastPrice(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  plot: PlotRect,
  candles: readonly Candle[],
  extent: PriceExtent,
  countdown: string | undefined,
  theme: ChartTheme,
): void {
  const last = candles[candles.length - 1]
  if (!last) return

  const y = priceToY(last.close, extent, plot)
  if (y < plot.y - 1 || y > plot.y + plot.height + 1) return

  const colour = last.close >= last.open ? theme.up : theme.down
  const right = plot.x + plot.width

  ctx.save()
  ctx.strokeStyle = colour
  ctx.globalAlpha = 0.7
  ctx.setLineDash([3, 3])
  ctx.beginPath()
  ctx.moveTo(plot.x, Math.round(y) + 0.5)
  ctx.lineTo(right, Math.round(y) + 0.5)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.globalAlpha = 1

  const gutter = canvasWidth - right - 2
  if (gutter < 30) {
    ctx.restore()
    return
  }

  const twoLine = countdown !== undefined
  const height = twoLine ? 30 : 19
  const top = clamp(y - height / 2, plot.y, plot.y + plot.height - height)

  ctx.fillStyle = colour
  ctx.fillRect(right + 1, top, gutter, height)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = TAG_FONT
  ctx.fillText(formatPrice(last.close), right + 6, top + (twoLine ? 10 : height / 2 + 0.5))

  if (countdown !== undefined) {
    ctx.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
    ctx.fillText(countdown, right + 6, top + 21)
  }
  ctx.restore()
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

  // A manual price scale can crop the auto-fit range, so wicks and bodies that
  // fall outside the plot must not paint over the axes.
  ctx.save()
  ctx.beginPath()
  ctx.rect(plot.x, plot.y, plot.width, plot.height)
  ctx.clip()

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

  ctx.restore()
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
