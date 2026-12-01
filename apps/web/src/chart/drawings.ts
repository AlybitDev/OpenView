import { indexToX, priceToY, yToPrice, type PlotRect, type PriceExtent } from './scales'
import {
  linearRegression,
  regressionValue,
  type Regression,
  type RegressionSample,
} from './regression'
import type { Candle } from './types'

/** An anchor in data space: a candle index and a price. */
export interface DrawingPoint {
  index: number
  price: number
  /**
   * Candle open time under the anchor, stamped when the drawing is committed.
   * It is the stable coordinate when older history is prepended: indices move,
   * timestamps do not.
   */
  time?: number
}

/** How strongly anchors stick to the nearest OHLC value. */
export type MagnetMode = 'off' | 'weak' | 'strong'

/** Weak magnet only snaps when the pointer is this close to a value, in pixels. */
export const WEAK_MAGNET_PX = 12

export type DrawingKind =
  | 'trendline'
  | 'horizontal'
  | 'horizontal-ray'
  | 'vertical'
  | 'ray'
  | 'extended'
  | 'angle'
  | 'crossline'
  | 'rectangle'
  | 'fibonacci'
  | 'parallel-channel'
  | 'flat-top-bottom'
  | 'disjoint-channel'
  | 'pitchfork'
  | 'schiff-pitchfork'
  | 'regression-trend'

export interface Drawing {
  id: string
  kind: DrawingKind
  /**
   * trendline, ray, extended and angle: [start, end]; horizontal,
   * horizontal-ray, vertical and crossline: [anchor]; parallel channel:
   * [base start, base end, offset]; flat top/bottom: [trend start, trend end,
   * flat level] (the level's index is ignored, the flat line spans the trend);
   * disjoint channel: [first start, first end, second start, second end] (the
   * second line stays parallel to the first, so the fourth anchor's price is
   * ignored and only its time sets where the second line ends); pitchfork
   * and Schiff pitchfork: [first point, base start, base end] (the median runs
   * through the base midpoint, from the first point or, for Schiff, from the
   * point halfway between the first point and the base start; the other two
   * tines run through the base ends); regression
   * trend: [range start, range end] (the prices are ignored; the fit comes
   * from the candles)
   */
  points: DrawingPoint[]
  color: string
}

/** Everything needed to convert between data space and pixels. */
export interface DrawingContext {
  plot: PlotRect
  extent: PriceExtent
  from: number
  to: number
  /** Number of loaded candles; data-driven ranges are clamped to them. */
  barCount: number
  /** Closing price at a bar index, or undefined outside the loaded data. */
  closeAt: (index: number) => number | undefined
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

/**
 * Records the candle time under each anchor. Commit paths call this so a
 * drawing can later be rebased when a range preset prepends older history.
 */
export function stampDrawingTimes(drawing: Drawing, candles: readonly Candle[]): Drawing {
  return {
    ...drawing,
    points: drawing.points.map((point) => {
      // An existing time is the anchor's source of truth. Only a point that
      // was just placed or moved (engine moves drop the field) needs stamping.
      if (point.time !== undefined) return point
      const time = timeForIndex(point.index, candles)
      return time === null ? point : { ...point, time }
    }),
  }
}

/**
 * Rebases drawings onto the current candle window. Anchors that carry a time
 * follow that time exactly (or sit off-screen when the window does not cover
 * it); legacy anchors without a time are stamped from their current index.
 * This runs when a symbol or range change swaps the loaded history.
 */
export function rebaseDrawings(
  drawings: readonly Drawing[],
  candles: readonly Candle[],
): Drawing[] {
  return drawings.map((drawing) => ({
    ...drawing,
    points: drawing.points.map((point) => {
      if (point.time === undefined) {
        const time = timeForIndex(point.index, candles)
        return time === null ? point : { ...point, time }
      }
      const index = candleIndexAt(point.time, candles)
      return index === null ? point : { ...point, index }
    }),
  }))
}

/**
 * Candle time for an index, extrapolating past either end at the bar interval.
 * Projected anchors (a disjoint channel's far end, for example) need a time
 * even when they sit beyond the loaded window.
 */
function timeForIndex(index: number, candles: readonly Candle[]): number | null {
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (!first || !last) return null

  const rounded = Math.round(index)
  const candle = candles[rounded]
  if (candle) return candle.time

  const next = candles[1]
  const interval = next ? next.time - first.time : 0
  if (interval <= 0) return null
  if (rounded < 0) return first.time + rounded * interval
  return last.time + (rounded - (candles.length - 1)) * interval
}

/**
 * Index of the candle closest to `time`. Times outside the window project
 * off-screen by whole intervals, so a drawing created against a longer series
 * stays attached to the right bar when that history is loaded again.
 */
function candleIndexAt(time: number, candles: readonly Candle[]): number | null {
  const first = candles[0]
  const last = candles[candles.length - 1]
  if (!first || !last) return null

  if (time < first.time || time > last.time) {
    const next = candles[1]
    const interval = next ? next.time - first.time : 0
    if (interval <= 0) return null
    if (time < first.time) return Math.floor((time - first.time) / interval)
    return candles.length - 1 + Math.ceil((time - last.time) / interval)
  }

  let low = 0
  let high = candles.length - 1
  while (low < high) {
    const mid = (low + high) >> 1
    const candle = candles[mid]
    if (candle && candle.time < time) low = mid + 1
    else high = mid
  }

  const after = candles[low]
  const before = candles[low - 1]
  if (!after) return before ? low - 1 : null
  if (!before) return low
  return Math.abs(before.time - time) <= Math.abs(after.time - time) ? low - 1 : low
}

/** Deviation multiplier for the upper and lower regression bands. */
const REGRESSION_DEVIATION = 1

/**
 * Least-squares fit over the closes between a regression-trend drawing's two
 * anchors. The anchors set the bar range; their prices do not affect the fit.
 * Returns null when fewer than two loaded bars fall inside the range.
 */
export function regressionForDrawing(
  drawing: Drawing,
  context: DrawingContext,
): Regression | null {
  const [first, second] = drawing.points
  if (!first || !second) return null

  const from = Math.max(0, Math.round(Math.min(first.index, second.index)))
  const to = Math.min(context.barCount - 1, Math.round(Math.max(first.index, second.index)))
  if (to - from < 1) return null

  const samples: RegressionSample[] = []
  for (let index = from; index <= to; index += 1) {
    const price = context.closeAt(index)
    if (price !== undefined) samples.push({ index, price })
  }
  return linearRegression(samples)
}

/** The base and band lines of a regression trend, in screen space. */
export interface RegressionChannelScreens {
  base: [ScreenPoint, ScreenPoint]
  upper: [ScreenPoint, ScreenPoint]
  lower: [ScreenPoint, ScreenPoint]
}

export function regressionChannelScreens(
  drawing: Drawing,
  context: DrawingContext,
): RegressionChannelScreens | null {
  const regression = regressionForDrawing(drawing, context)
  if (!regression) return null

  const start = regressionValue(regression, regression.from)
  const end = regressionValue(regression, regression.to)
  const band = regression.deviation * REGRESSION_DEVIATION
  const screen = (index: number, price: number) => drawingToScreen({ index, price }, context)

  return {
    base: [screen(regression.from, start), screen(regression.to, end)],
    upper: [screen(regression.from, start + band), screen(regression.to, end + band)],
    lower: [screen(regression.from, start - band), screen(regression.to, end - band)],
  }
}

/** The sloped line and the flat boundary of a flat top/bottom, in screen space. */
export interface FlatTopBottomScreens {
  base: [ScreenPoint, ScreenPoint]
  flat: [ScreenPoint, ScreenPoint]
}

/**
 * Screen-space geometry of a flat top/bottom. The first two anchors define the
 * sloped line and its time range; the third sets the price of the horizontal
 * boundary, which spans that same range. Returns null until all three anchors
 * exist, so the two-click preview can still draw the sloped line alone.
 */
export function flatTopBottomScreens(
  drawing: Drawing,
  context: DrawingContext,
): FlatTopBottomScreens | null {
  const [start, end, level] = drawing.points
  if (!start || !end || !level) return null

  const a = drawingToScreen(start, context)
  const b = drawingToScreen(end, context)
  const y = priceToY(level.price, context.extent, context.plot)
  return {
    base: [a, b],
    flat: [
      { x: a.x, y },
      { x: b.x, y },
    ],
  }
}

/** The two parallel lines of a disjoint channel, in screen space. */
export interface DisjointChannelScreens {
  base: [ScreenPoint, ScreenPoint]
  parallel: [ScreenPoint, ScreenPoint]
}

/**
 * Screen-space geometry of a disjoint channel. The first two anchors define
 * one line; the third starts a second line with the same slope, which ends at
 * the fourth anchor's time. Both lines are parallel but need not cover the
 * same bars, so unlike a parallel channel their ends do not line up.
 *
 * A drawing still being placed has no fourth anchor: its second line keeps the
 * first line's bar span. The fourth anchor's price is never read.
 */
export function disjointChannelScreens(
  drawing: Drawing,
  context: DrawingContext,
): DisjointChannelScreens | null {
  const [start, end, second] = drawing.points
  if (!start || !end || !second) return null

  const a = drawingToScreen(start, context)
  const b = drawingToScreen(end, context)
  const c = drawingToScreen(second, context)
  const dx = b.x - a.x

  if (dx === 0) {
    // A vertical first line has no slope to copy; shift the second line by the
    // same vertical extent and keep every horizontal position the same.
    return { base: [a, b], parallel: [c, { x: c.x, y: c.y + (b.y - a.y) }] }
  }

  const fourth = drawing.points[3]
  const endIndex = fourth ? fourth.index : second.index + (end.index - start.index)
  const endX = indexToX(endIndex, context.from, context.to, context.plot)
  const slope = (b.y - a.y) / dx
  return {
    base: [a, b],
    parallel: [c, { x: endX, y: c.y + slope * (endX - c.x) }],
  }
}

/**
 * The filled band of a disjoint channel: the area between the two lines, cut
 * to the bars both of them cover. Returns null when they do not overlap in
 * time or when the lines are vertical.
 */
export function disjointChannelBand(
  channel: DisjointChannelScreens,
): [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint] | null {
  const [baseStart, baseEnd] = channel.base
  const [parallelStart, parallelEnd] = channel.parallel

  const left = Math.max(
    Math.min(baseStart.x, baseEnd.x),
    Math.min(parallelStart.x, parallelEnd.x),
  )
  const right = Math.min(
    Math.max(baseStart.x, baseEnd.x),
    Math.max(parallelStart.x, parallelEnd.x),
  )
  if (right <= left) return null

  const baseLeft = lineYAtX(baseStart, baseEnd, left)
  const baseRight = lineYAtX(baseStart, baseEnd, right)
  const parallelLeft = lineYAtX(parallelStart, parallelEnd, left)
  const parallelRight = lineYAtX(parallelStart, parallelEnd, right)
  if (baseLeft === null || baseRight === null || parallelLeft === null || parallelRight === null) {
    return null
  }

  return [
    { x: left, y: baseLeft },
    { x: right, y: baseRight },
    { x: right, y: parallelRight },
    { x: left, y: parallelLeft },
  ]
}

/**
 * The fourth anchor a newly placed disjoint channel needs: the end of its
 * second line. The line starts where the third anchor does and spans the same
 * number of bars as the first, so a fresh channel keeps its second line as
 * long as the first. Only the returned index is read later; the price keeps
 * the stored anchors consistent.
 */
export function disjointChannelEnd(points: readonly DrawingPoint[]): DrawingPoint | null {
  const [start, end, second] = points
  if (!start || !end || !second) return null

  const index = second.index + (end.index - start.index)
  const span = end.index - start.index
  const price =
    span === 0
      ? second.price + (end.price - start.price)
      : second.price + ((end.price - start.price) / span) * (index - second.index)
  return { index, price }
}

/**
 * Screen-space geometry of a pitchfork. The first anchor starts the median,
 * which runs through the midpoint of the base set by the other two anchors.
 * A Schiff pitchfork keeps that first anchor's time but starts the median
 * halfway towards the base's first end, which flattens the fork after a sharp
 * first swing. The two tines always start at the base ends, stay parallel to
 * the median and extend with it to the plot edge, so the fork covers the bars
 * that have not printed yet.
 *
 * Returns null until all three anchors exist, and when the median has no
 * direction. A drawing still being placed has only its first guide line.
 */
export interface PitchforkScreens {
  median: [ScreenPoint, ScreenPoint]
  tines: [[ScreenPoint, ScreenPoint], [ScreenPoint, ScreenPoint]]
  base: [ScreenPoint, ScreenPoint]
}

export function pitchforkScreens(
  drawing: Drawing,
  context: DrawingContext,
): PitchforkScreens | null {
  const [origin, first, second] = drawing.points
  if (!origin || !first || !second) return null

  const pivot = drawingToScreen(origin, context)
  const a = drawingToScreen(first, context)
  const b = drawingToScreen(second, context)
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }

  // Schiff moves the median's origin halfway to the base's first end in price
  // only; the anchor itself stays where the user put it.
  const medianStart =
    drawing.kind === 'schiff-pitchfork'
      ? { x: pivot.x, y: (pivot.y + a.y) / 2 }
      : pivot
  const dx = mid.x - medianStart.x
  const dy = mid.y - medianStart.y
  if (Math.hypot(dx, dy) < 1e-6) return null

  // A prong's direction is the median's: that is what keeps the three lines
  // parallel however the base is tilted.
  const prong = (start: ScreenPoint) =>
    rayToPlotEdge(start, { x: start.x + dx, y: start.y + dy }, context.plot)

  return {
    median: [medianStart, rayToPlotEdge(medianStart, mid, context.plot)],
    tines: [
      [a, prong(a)],
      [b, prong(b)],
    ],
    base: [a, b],
  }
}

/**
 * Screen positions of a drawing's editable handles. A regression trend's
 * handles sit on its fitted base line, not at the prices that happened to be
 * under the pointer when the range was drawn. A flat top/bottom's level handle
 * is centred on the flat boundary, because its horizontal position is derived
 * from the two trend anchors. A disjoint channel's end handle sits on the
 * derived second line, whose price comes from the first.
 */
export function drawingAnchors(drawing: Drawing, context: DrawingContext): ScreenPoint[] {
  if (drawing.kind === 'disjoint-channel') {
    const channel = disjointChannelScreens(drawing, context)
    if (channel) {
      // A vertical first line leaves the end handle nowhere meaningful: the
      // second line keeps its length instead of ending at a time.
      if (channel.base[0].x === channel.base[1].x) {
        return [channel.base[0], channel.base[1], channel.parallel[0]]
      }
      return [
        channel.base[0],
        channel.base[1],
        channel.parallel[0],
        channel.parallel[1],
      ]
    }
  }

  if (drawing.kind === 'regression-trend') {
    const regression = regressionForDrawing(drawing, context)
    if (regression) {
      return drawing.points.map((point) =>
        drawingToScreen(
          { index: point.index, price: regressionValue(regression, point.index) },
          context,
        ),
      )
    }
  }

  if (drawing.kind === 'flat-top-bottom') {
    const [start, end, level] = drawing.points
    if (start && end && level) {
      return [
        drawingToScreen(start, context),
        drawingToScreen(end, context),
        drawingToScreen({ index: (start.index + end.index) / 2, price: level.price }, context),
      ]
    }
  }

  return drawing.points.map((point) => drawingToScreen(point, context))
}

/** True when `point` is within `tolerance` pixels of the drawing. */
export function hitTest(
  drawing: Drawing,
  point: ScreenPoint,
  context: DrawingContext,
  tolerance = 6,
): boolean {
  if (drawing.kind === 'horizontal' || drawing.kind === 'horizontal-ray') {
    const anchor = drawing.points[0]
    if (!anchor) return false
    const a = drawingToScreen(anchor, context)
    // A horizontal ray only occupies the side of its origin it points to.
    if (drawing.kind === 'horizontal-ray' && point.x < a.x - tolerance) return false
    return Math.abs(point.y - a.y) <= tolerance
  }

  if (drawing.kind === 'vertical') {
    const anchor = drawing.points[0]
    if (!anchor) return false
    return Math.abs(point.x - drawingToScreen(anchor, context).x) <= tolerance
  }

  if (drawing.kind === 'crossline') {
    const anchor = drawing.points[0]
    if (!anchor) return false
    const a = drawingToScreen(anchor, context)
    return Math.abs(point.x - a.x) <= tolerance || Math.abs(point.y - a.y) <= tolerance
  }

  const [start, end] = drawing.points
  if (!start || !end) return false

  const a = drawingToScreen(start, context)
  const b = drawingToScreen(end, context)

  if (drawing.kind === 'ray') {
    return distanceToRay(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance
  }

  if (drawing.kind === 'extended') {
    return distanceToLine(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance
  }

  if (drawing.kind === 'rectangle') {
    const left = Math.min(a.x, b.x)
    const right = Math.max(a.x, b.x)
    const top = Math.min(a.y, b.y)
    const bottom = Math.max(a.y, b.y)

    const inside =
      point.x >= left && point.x <= right && point.y >= top && point.y <= bottom
    if (inside) return true

    const edges: [number, number, number, number][] = [
      [left, top, right, top],
      [right, top, right, bottom],
      [right, bottom, left, bottom],
      [left, bottom, left, top],
    ]
    return edges.some(
      ([x1, y1, x2, y2]) => distanceToSegment(point.x, point.y, x1, y1, x2, y2) <= tolerance,
    )
  }

  if (drawing.kind === 'fibonacci') {
    return FIB_LEVELS.some((level) => {
      const y = a.y + (b.y - a.y) * level
      return Math.abs(point.y - y) <= tolerance
    })
  }

  if (drawing.kind === 'parallel-channel') {
    const offset = drawing.points[2]
    if (!offset) return false
    const c = drawingToScreen(offset, context)
    const [offsetStart, offsetEnd] = parallelChannelLine(a, b, c)
    if (
      distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance ||
      distanceToSegment(point.x, point.y, offsetStart.x, offsetStart.y, offsetEnd.x, offsetEnd.y) <=
        tolerance
    ) {
      return true
    }
    return pointInPolygon(point, [a, b, offsetEnd, offsetStart])
  }

  if (drawing.kind === 'flat-top-bottom') {
    const channel = flatTopBottomScreens(drawing, context)
    if (!channel) {
      // Two anchors only: the sloped line is all there is to select yet.
      return distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance
    }

    const { base, flat } = channel
    if (
      distanceToSegment(point.x, point.y, base[0].x, base[0].y, base[1].x, base[1].y) <=
        tolerance ||
      distanceToSegment(point.x, point.y, flat[0].x, flat[0].y, flat[1].x, flat[1].y) <=
        tolerance
    ) {
      return true
    }

    // Between the two boundaries, tested as a vertical band rather than as a
    // polygon: when the flat level crosses the sloped line the outline is a
    // bowtie, and ray casting would disagree with the canvas fill about which
    // lobe is inside.
    const dx = base[1].x - base[0].x
    const left = Math.min(base[0].x, base[1].x)
    const right = Math.max(base[0].x, base[1].x)
    if (dx === 0 || point.x < left || point.x > right) return false

    const baseY = base[0].y + ((point.x - base[0].x) / dx) * (base[1].y - base[0].y)
    const top = Math.min(baseY, flat[0].y)
    const bottom = Math.max(baseY, flat[0].y)
    return point.y >= top && point.y <= bottom
  }

  if (drawing.kind === 'disjoint-channel') {
    const channel = disjointChannelScreens(drawing, context)
    if (!channel) {
      // Two anchors only: the first line is all there is to select yet.
      return distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance
    }

    const [origin, tip] = channel.parallel
    if (
      distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance ||
      distanceToSegment(point.x, point.y, origin.x, origin.y, tip.x, tip.y) <= tolerance
    ) {
      return true
    }

    // The fill only exists where both lines run: the second line may start
    // after the first or end before it. A span that only touches has no width
    // and must not become an invisible connector.
    const left = Math.max(Math.min(a.x, b.x), Math.min(origin.x, tip.x))
    const right = Math.min(Math.max(a.x, b.x), Math.max(origin.x, tip.x))
    if (right <= left || point.x < left || point.x > right) return false

    const baseY = lineYAtX(a, b, point.x)
    const parallelY = lineYAtX(origin, tip, point.x)
    if (baseY === null || parallelY === null) return false
    return point.y >= Math.min(baseY, parallelY) && point.y <= Math.max(baseY, parallelY)
  }

  if (drawing.kind === 'pitchfork' || drawing.kind === 'schiff-pitchfork') {
    const fork = pitchforkScreens(drawing, context)
    if (!fork) {
      // Two anchors only: while placing, the line between them is the guide.
      // A complete fork with no median direction draws only its base, so it is
      // selectable on that base and nowhere else.
      if (!drawing.points[2]) {
        return distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance
      }
      const c = drawingToScreen(drawing.points[2], context)
      return distanceToSegment(point.x, point.y, b.x, b.y, c.x, c.y) <= tolerance
    }

    const lines: [ScreenPoint, ScreenPoint][] = [fork.median, ...fork.tines, fork.base]
    return lines.some(
      ([from, to]) =>
        distanceToSegment(point.x, point.y, from.x, from.y, to.x, to.y) <= tolerance,
    )
  }

  if (drawing.kind === 'regression-trend') {
    const channel = regressionChannelScreens(drawing, context)
    if (!channel) {
      // A range with fewer than two loaded bars cannot be fitted; the renderer
      // still draws the stored span, so it must stay selectable.
      return distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance
    }

    const lines = [channel.base, channel.upper, channel.lower]
    if (
      lines.some(
        ([from, to]) =>
          distanceToSegment(point.x, point.y, from.x, from.y, to.x, to.y) <= tolerance,
      )
    ) {
      return true
    }
    return pointInPolygon(point, [
      channel.upper[0],
      channel.upper[1],
      channel.lower[1],
      channel.lower[0],
    ])
  }

  return distanceToSegment(point.x, point.y, a.x, a.y, b.x, b.y) <= tolerance
}

/** Index of the anchor within `tolerance` of `point`, or -1. */
export function hitTestAnchor(
  drawing: Drawing,
  point: ScreenPoint,
  context: DrawingContext,
  tolerance = 8,
): number {
  const anchors = drawingAnchors(drawing, context)
  for (let i = 0; i < anchors.length; i += 1) {
    const anchor = anchors[i]
    if (!anchor) continue
    if (Math.hypot(anchor.x - point.x, anchor.y - point.y) <= tolerance) return i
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
    points: drawing.points.map((point) => {
      const moved = { index: point.index + deltaIndex, price: point.price + deltaPrice }
      // A price-only move must not restamp a projected anchor through a nearby
      // index; its original candle time is still the source of truth.
      return deltaIndex === 0 && point.time !== undefined
        ? { ...moved, time: point.time }
        : moved
    }),
  }
}

export function moveAnchor(
  drawing: Drawing,
  anchorIndex: number,
  point: DrawingPoint,
): Drawing {
  return {
    ...drawing,
    points: drawing.points.map((current, index) => {
      if (index !== anchorIndex) return current
      if (
        point.time === undefined &&
        point.index === current.index &&
        current.time !== undefined
      ) {
        return { ...point, time: current.time }
      }
      return point
    }),
  }
}

export function removeDrawing(drawings: readonly Drawing[], id: string): Drawing[] {
  return drawings.filter((drawing) => drawing.id !== id)
}

/** Fibonacci retracement levels drawn between the two anchors. */
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const

/**
 * Nearest of the candle's four prices. Magnet mode uses this so anchors land on
 * values a trader can name rather than on arbitrary pixels. A finite
 * `tolerance` leaves the price untouched unless a value is close enough, which
 * is how the weak magnet differs from the strong one.
 */
export function snapPrice(price: number, candle: Candle, tolerance = Infinity): number {
  const candidates = [candle.open, candle.high, candle.low, candle.close]
  let best = candidates[0] ?? price
  let distance = Math.abs(best - price)

  for (const candidate of candidates) {
    const next = Math.abs(candidate - price)
    if (next < distance) {
      best = candidate
      distance = next
    }
  }
  return distance <= tolerance ? best : price
}

/** The numbers shown while the measure tool spans two points. */
export interface Measurement {
  /** End price minus start price. */
  deltaPrice: number
  /** `deltaPrice` as a percentage of the start price. */
  percent: number
  /** Whole bars between the two anchors. */
  bars: number
}

export function measureBetween(a: DrawingPoint, b: DrawingPoint): Measurement {
  const deltaPrice = b.price - a.price
  const percent = a.price === 0 ? 0 : (deltaPrice / a.price) * 100
  return { deltaPrice, percent, bars: Math.abs(b.index - a.index) }
}

/** Where a ray starting at `a` and passing through `b` leaves the plot. */
export function rayEnd(a: ScreenPoint, b: ScreenPoint, plot: PlotRect): ScreenPoint {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx === 0 && dy === 0) return b

  const candidates: number[] = []
  if (dx > 0) candidates.push((plot.x + plot.width - a.x) / dx)
  if (dx < 0) candidates.push((plot.x - a.x) / dx)
  if (dy > 0) candidates.push((plot.y + plot.height - a.y) / dy)
  if (dy < 0) candidates.push((plot.y - a.y) / dy)

  const positive = candidates.filter((value) => value > 0)
  const t = positive.length > 0 ? Math.max(1, Math.min(...positive)) : 1
  return { x: a.x + dx * t, y: a.y + dy * t }
}

/**
 * The point where the ray from `a` towards `b` leaves the plot. Unlike
 * `lineSpan`, the line is not extended backwards: a pitchfork's lines start at
 * their anchors and forecast forward only. Starts outside the plot are
 * tolerated, so panning an anchor off-screen still leaves a ray across the
 * visible chart.
 */
function rayToPlotEdge(a: ScreenPoint, b: ScreenPoint, plot: PlotRect): ScreenPoint {
  const [first, last] = lineSpan(a, b, plot)
  const dx = b.x - a.x
  const dy = b.y - a.y
  const ahead = (point: ScreenPoint) => (point.x - a.x) * dx + (point.y - a.y) * dy
  if (ahead(first) <= 0 && ahead(last) <= 0) return a
  return ahead(first) >= ahead(last) ? first : last
}

/**
 * The two points where the infinite line through `a` and `b` leaves the plot.
 * An extended line is a trendline that continues in both directions, so the
 * drawn span is longer than the anchors.
 */
export function lineSpan(a: ScreenPoint, b: ScreenPoint, plot: PlotRect): [ScreenPoint, ScreenPoint] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx === 0 && dy === 0) return [a, b]

  const candidates: number[] = []
  if (dx !== 0) {
    candidates.push((plot.x - a.x) / dx, (plot.x + plot.width - a.x) / dx)
  }
  if (dy !== 0) {
    candidates.push((plot.y - a.y) / dy, (plot.y + plot.height - a.y) / dy)
  }

  // Each edge gives a t; keep the ones whose point actually falls inside the
  // rectangle. A line crosses a convex rectangle at exactly two edges.
  const epsilon = 1e-6
  const hits = candidates
    .map((t) => ({ t, x: a.x + dx * t, y: a.y + dy * t }))
    .filter(
      ({ x, y }) =>
        x >= plot.x - epsilon &&
        x <= plot.x + plot.width + epsilon &&
        y >= plot.y - epsilon &&
        y <= plot.y + plot.height + epsilon,
    )
    .sort((first, second) => first.t - second.t)

  const first = hits[0]
  const last = hits[hits.length - 1]
  if (!first || !last || first === last) return [a, b]
  return [
    { x: first.x, y: first.y },
    { x: last.x, y: last.y },
  ]
}

/**
 * Screen-space endpoints of a parallel channel's second line. The third anchor
 * sets the line's offset; it keeps the baseline's slope and spans the same time
 * range, so a click in the middle of the channel widens it instead of sliding
 * the line sideways.
 */
export function parallelChannelLine(
  a: ScreenPoint,
  b: ScreenPoint,
  offset: ScreenPoint,
): [ScreenPoint, ScreenPoint] {
  const dx = b.x - a.x

  if (dx === 0) {
    // A vertical baseline has no horizontal span; keep the vertical extent and
    // shift it by the same amount as the third anchor.
    return [
      { x: offset.x, y: offset.y },
      { x: offset.x, y: b.y + (offset.y - a.y) },
    ]
  }

  const slope = (b.y - a.y) / dx
  return [
    { x: a.x, y: offset.y + slope * (a.x - offset.x) },
    { x: b.x, y: offset.y + slope * (b.x - offset.x) },
  ]
}

/**
 * Screen-space angle of `a -> b` in degrees, counter-clockwise from the +x
 * axis. Pixels grow downwards, so the sign is flipped to make a rising line
 * positive. The trend-angle tool labels its segment with this value.
 */
export function angleBetween(a: ScreenPoint, b: ScreenPoint): number {
  return (Math.atan2(a.y - b.y, b.x - a.x) * 180) / Math.PI
}

export function createDrawing(
  kind: DrawingKind,
  points: DrawingPoint[],
  options: { id: string; color: string },
): Drawing {
  return { id: options.id, kind, points, color: options.color }
}

function distanceToRay(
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

  const t = ((px - ax) * dx + (py - ay) * dy) / lengthSquared
  if (t <= 0) return Math.hypot(px - ax, py - ay)

  return Math.abs((px - ax) * dy - (py - ay) * dx) / Math.sqrt(lengthSquared)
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

/** The y of the line through `a` and `b` at `x`, or null when it is vertical. */
function lineYAtX(a: ScreenPoint, b: ScreenPoint, x: number): number | null {
  const dx = b.x - a.x
  if (dx === 0) return null
  return a.y + ((x - a.x) / dx) * (b.y - a.y)
}

/** Distance from a point to the infinite line through `a` and `b`. */
function distanceToLine(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const length = Math.hypot(dx, dy)
  if (length === 0) return Math.hypot(px - ax, py - ay)

  return Math.abs((px - ax) * dy - (py - ay) * dx) / length
}

/**
 * Ray-casting point-in-polygon test. The polygon may be convex or concave;
 * a degenerate (zero-area) shape never contains a point.
 */
function pointInPolygon(point: ScreenPoint, polygon: readonly ScreenPoint[]): boolean {
  let inside = false
  let previous = polygon[polygon.length - 1]

  for (const current of polygon) {
    if (!previous) return false
    const crosses = (current.y > point.y) !== (previous.y > point.y)
    if (
      crosses &&
      point.x <
        ((previous.x - current.x) * (point.y - current.y)) / (previous.y - current.y) +
          current.x
    ) {
      inside = !inside
    }
    previous = current
  }

  return inside
}
