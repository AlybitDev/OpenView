import type { ChartType } from './chartTypes'
import { drawSeries } from './series'
import type { Candle } from './types'
import { candleWidth, clamp, indexToX, priceToY, type PlotRect, type PriceExtent } from './scales'
import type { TimeTick } from './timeAxis'
import { studyLayout } from './layout'
import { paneStudies, studyExtent, type StudyPane } from './studies'
import { formatCompact, formatPrice } from '../lib/format'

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
  background: '#131722',
  grid: 'rgba(42, 46, 57, 0.6)',
  border: '#2a2e39',
  label: '#d1d4dc',
  labelBackground: '#363a45',
  up: '#26a69a',
  down: '#ef5350',
  crosshair: '#9598a1',
  text: '#787b86',
}

/** The same trading colours on white glass. */
export const lightTheme: ChartTheme = {
  background: '#f8f9fd',
  grid: 'rgba(19, 23, 34, 0.07)',
  border: 'rgba(19, 23, 34, 0.12)',
  label: '#131722',
  labelBackground: '#363a45',
  up: '#26a69a',
  down: '#ef5350',
  crosshair: '#6a6d78',
  text: '#5d606b',
}

export interface OverlaySeries {
  id: string
  label: string
  color: string
  /** One value per candle; `null` where the indicator is not defined yet. */
  values: readonly (number | null)[]
  /** Lines of one indicator share a legend row, under this name. */
  group?: { id: string; label: string }
  /** Draw points rather than a line (Parabolic SAR). */
  dots?: boolean
  /** Shade between this line and these values. */
  fill?: readonly (number | null)[]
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
  /** Calendar-aligned labels for the time axis. */
  timeTicks: readonly TimeTick[]
  /** Indicator lines drawn above the candles. */
  overlays?: readonly OverlaySeries[]
  chartType?: ChartType
  /** Lower panes drawn beneath the price chart. */
  studies?: readonly StudyPane[]
  /** Time left in the current candle, drawn under the live price tag. */
  countdown?: string
  /** The bar the live price tag reads, when `candles` are restyled. */
  lastBar?: Candle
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
    studies = [],
    timeTicks,
    countdown,
    theme,
  } = input

  const panes = paneStudies(studies)
  const { main, studies: studyRects } = studyLayout(plot, panes.length)

  ctx.save()
  // Left see-through: the pane behind supplies the glass surface.
  ctx.clearRect(0, 0, width, height)
  ctx.font = AXIS_FONT
  ctx.lineWidth = 1

  drawPriceGrid(ctx, main, extent, priceTicks, theme)
  drawTimeAxis(ctx, plot, from, to, timeTicks, theme)
  // Volume sits behind the price, along the foot of the main pane.
  if (panes.length !== studies.length) drawVolume(ctx, main, candles, from, to, main.height * VOLUME_SHARE, theme)
  drawSeries(ctx, input.chartType ?? 'candles', {
    plot: main,
    candles,
    from,
    to,
    extent,
    up: theme.up,
    down: theme.down,
    line: '#2962ff',
    background: theme.background,
  })
  if (overlays.length > 0) drawOverlays(ctx, main, overlays, extent, from, to)
  drawAxisBorder(ctx, main, theme)

  for (let index = 0; index < panes.length; index += 1) {
    const pane = studyRects[index]
    const study = panes[index]
    if (!pane || !study) continue
    drawStudy(ctx, pane, study, candles, from, to, theme)
    drawAxisBorder(ctx, pane, theme)
  }

  drawLastPrice(ctx, width, main, input.lastBar ?? candles.at(-1), extent, countdown, theme)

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
  from: number,
  to: number,
  ticks: readonly TimeTick[],
  theme: ChartTheme,
): void {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (const tick of ticks) {
    const x = Math.round(indexToX(tick.index, from, to, plot)) + 0.5
    if (x < plot.x || x > plot.x + plot.width) continue
    ctx.strokeStyle = tick.major ? theme.border : theme.grid
    ctx.beginPath()
    ctx.moveTo(x, plot.y)
    ctx.lineTo(x, plot.y + plot.height)
    ctx.stroke()
    ctx.fillStyle = tick.major ? theme.label : theme.text
    ctx.fillText(tick.label, x, plot.y + plot.height + 7)
  }
}

/** The whole candles touched by a fractional window. */
export function barsIn(from: number, to: number, total: number): { first: number; end: number } {
  return { first: Math.max(0, Math.floor(from)), end: Math.min(total, Math.ceil(to)) }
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
  const { first, end } = barsIn(from, to, candles.length)
  let max = 0
  for (let index = first; index < end; index += 1) {
    const volume = candles[index]?.volume ?? 0
    if (volume > max) max = volume
  }
  if (max <= 0) return []

  const baseline = plot.y + plot.height
  const slot = plot.width / Math.max(1, to - from)
  const width = Math.max(1, Math.round(slot * 0.7))
  const bars: VolumeBar[] = []

  for (let index = first; index < end; index += 1) {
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

const VOLUME_SHARE = 0.18

function drawVolume(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  candles: readonly Candle[],
  from: number,
  to: number,
  height: number,
  theme: ChartTheme,
  tint?: string,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(plot.x, plot.y, plot.width, plot.height)
  ctx.clip()
  ctx.globalAlpha = 0.5
  for (const bar of volumeBars(candles, from, to, plot, height)) {
    ctx.fillStyle = tint ?? (bar.up ? theme.up : theme.down)
    ctx.fillRect(bar.x, bar.y, bar.width, bar.height)
  }
  ctx.restore()
}

function drawStudy(
  ctx: CanvasRenderingContext2D,
  pane: PlotRect,
  study: StudyPane,
  candles: readonly Candle[],
  from: number,
  to: number,
  theme: ChartTheme,
): void {
  const extent = studyExtent(study, Math.floor(from), Math.ceil(to))
  const guides = study.guides ?? (study.histogram ? [0] : [])

  ctx.save()
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.rect(pane.x, pane.y, pane.width, pane.height)
  ctx.clip()

  ctx.strokeStyle = theme.grid
  ctx.beginPath()
  for (const level of guides) {
    const y = Math.round(priceToY(level, extent, pane)) + 0.5
    ctx.moveTo(pane.x, y)
    ctx.lineTo(pane.x + pane.width, y)
  }
  ctx.stroke()

  if (study.bars) {
    drawVolume(ctx, pane, candles, from, to, pane.height, theme, study.tint)
  } else {
    const zero = priceToY(0, extent, pane)
    const width = Math.max(1, Math.round(candleWidth(pane, to - from) * 0.6))

    if (study.histogram) {
      for (let index = Math.floor(from); index < to; index += 1) {
        const value = study.histogram[index]
        if (value === null || value === undefined) continue
        const y = priceToY(value, extent, pane)
        ctx.fillStyle = study.tint ?? (value >= 0 ? theme.up : theme.down)
        ctx.fillRect(
          Math.round(indexToX(index, from, to, pane) - width / 2),
          Math.round(Math.min(y, zero)),
          width,
          Math.max(1, Math.round(Math.abs(zero - y))),
        )
      }
    }

    drawStudyLine(ctx, pane, study.values, extent, study.color, from, to)
    if (study.signal) {
      drawStudyLine(ctx, pane, study.signal, extent, study.signalColor ?? theme.text, from, to)
    }
    for (const line of study.extra ?? []) drawStudyLine(ctx, pane, line.values, extent, line.color, from, to)
  }

  ctx.restore()

  // Pane title and gutter values sit outside the clip so they cannot be cut.
  ctx.fillStyle = study.color
  ctx.font = '10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(study.label, pane.x + 4, pane.y + 9)

  ctx.fillStyle = theme.text
  const onScale = study.guides?.filter((level) => level >= extent.min && level <= extent.max) ?? []
  for (const level of onScale.length > 0 ? onScale : [extent.max]) {
    // Clamp into the pane: an auto-fit maximum maps exactly to the top edge,
    // where an unclamped label would be rejected and the pane would show no
    // numeric scale at all.
    const labelY = Math.min(
      Math.max(priceToY(level, extent, pane), pane.y + 4),
      pane.y + pane.height - 4,
    )
    ctx.fillText(
      study.bars ? formatCompact(level) : formatPrice(level),
      pane.x + pane.width + 8,
      labelY,
    )
  }
}

function drawStudyLine(
  ctx: CanvasRenderingContext2D,
  pane: PlotRect,
  values: readonly (number | null)[],
  extent: PriceExtent,
  color: string,
  from: number,
  to: number,
): void {
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.lineJoin = 'round'
  ctx.beginPath()

  let started = false
  for (let index = Math.floor(from); index < to; index += 1) {
    const value = values[index]
    if (value === null || value === undefined) {
      started = false
      continue
    }
    const x = indexToX(index, from, to, pane)
    const y = priceToY(value, extent, pane)
    if (started) ctx.lineTo(x, y)
    else {
      ctx.moveTo(x, y)
      started = true
    }
  }
  ctx.stroke()
}

function drawLastPrice(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  plot: PlotRect,
  last: Candle | undefined,
  extent: PriceExtent,
  countdown: string | undefined,
  theme: ChartTheme,
): void {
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
    if (overlay.fill) fillBetween(ctx, plot, overlay, extent, from, to)
    ctx.strokeStyle = overlay.color
    if (overlay.dots) {
      ctx.fillStyle = overlay.color
      for (let index = Math.floor(from); index < to; index += 1) {
        const value = overlay.values[index]
        if (value === null || value === undefined) continue
        ctx.beginPath()
        ctx.arc(indexToX(index, from, to, plot), priceToY(value, extent, plot), 1.6, 0, Math.PI * 2)
        ctx.fill()
      }
      continue
    }
    ctx.beginPath()

    let started = false
    for (let index = Math.floor(from); index < to; index += 1) {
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

/** Shades bar by bar, so a crossing of the two lines needs no special case. */
function fillBetween(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  overlay: OverlaySeries,
  extent: PriceExtent,
  from: number,
  to: number,
): void {
  ctx.save()
  ctx.globalAlpha = 0.09
  ctx.fillStyle = overlay.color
  for (let index = Math.floor(from) + 1; index < to; index += 1) {
    const corners = [
      [index - 1, overlay.values[index - 1]],
      [index, overlay.values[index]],
      [index, overlay.fill?.[index]],
      [index - 1, overlay.fill?.[index - 1]],
    ] as const
    if (corners.some(([, value]) => value === null || value === undefined)) continue
    ctx.beginPath()
    for (const [at, value] of corners) ctx.lineTo(indexToX(at, from, to, plot), priceToY(value as number, extent, plot))
    ctx.fill()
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
