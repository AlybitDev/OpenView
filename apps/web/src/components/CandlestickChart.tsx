import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { darkTheme, renderChart, type OverlaySeries } from '../chart/render'
import { plotRect } from '../chart/layout'
import { niceTicks, priceExtent, scalePriceExtent, clampPriceZoom, visibleRange, xToIndex, type PlotRect } from '../chart/scales'
import type { Candle, Viewport } from '../chart/types'
import type { StudyPane } from '../chart/studies'
import {
  panViewport,
  pinchFactor,
  timeAxisZoomFactor,
  visibleBars,
  zoomViewport,
  zoomViewportAround,
} from '../chart/viewport'
import { formatAxisTime } from '../lib/format'
import './CandlestickChart.css'

export interface HoverInfo {
  index: number
  candle: Candle
}

/** Drag distance on an axis to double or halve its scale. */
const AXIS_ZOOM_PER_PIXEL = Math.log(2) / 160

type Axis = 'time' | 'price'

interface AxisGesture {
  pointerId: number
  axis: Axis
  startX: number
  startY: number
  timeStart: Viewport
  priceStart: number
  /** Candle index the time axis scales around. */
  anchor: number
}

interface CandlestickChartProps {
  candles: readonly Candle[]
  range: Viewport
  overlays?: readonly OverlaySeries[]
  /** Lower indicator panes beneath the candles. */
  studies?: readonly StudyPane[]
  /** Time left in the current candle, shown under the live price tag. */
  countdown?: string
  /** Vertical scale multiplier: 1 fits the visible candles. */
  priceZoom?: number
  onRangeChange?: (next: Viewport) => void
  onPriceZoomChange?: (zoom: number) => void
  onHoverChange?: (hover: HoverInfo | null) => void
}

export function CandlestickChart({
  candles,
  range: requestedRange,
  overlays = [],
  studies = [],
  countdown,
  priceZoom = 1,
  onRangeChange,
  onPriceZoomChange,
  onHoverChange,
}: CandlestickChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  /** Every pointer currently down on the canvas, by id. Two of them pinch. */
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const panRef = useRef<{ pointerId: number; startX: number; from: number; count: number } | null>(
    null,
  )
  const pinchRef = useRef<{ startDistance: number; anchor: number; viewport: Viewport } | null>(
    null,
  )
  const axisRef = useRef<AxisGesture | null>(null)
  /** Trackpads emit many tiny deltas; one zoom step per normalized threshold. */
  const wheelRef = useRef(0)

  const range = visibleRange(candles.length, requestedRange)

  // The last viewport this chart emitted, which can be one render ahead of the
  // committed `range` prop. Restarted gestures must continue from it, or the
  // chart jumps back to the previous position when a finger lifts.
  const latestRangeRef = useRef<Viewport>(range)
  useEffect(() => {
    latestRangeRef.current = range
  }, [range])

  function emitRange(next: Viewport) {
    latestRangeRef.current = next
    onRangeChange?.(next)
  }

  const onHoverChangeRef = useRef(onHoverChange)
  useEffect(() => {
    onHoverChangeRef.current = onHoverChange
  }, [onHoverChange])

  useEffect(() => {
    const element = wrapRef.current
    if (!element) return

    let previous = { width: 0, height: 0 }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      if (width === previous.width && height === previous.height) return

      // The crosshair is stored in pixels, so it no longer points at the same
      // candle once the plot geometry changes.
      previous = { width, height }
      setSize(previous)
      setHover(null)
      onHoverChangeRef.current?.(null)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const lastCandle = candles[candles.length - 1]

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || size.width < 2 || size.height < 2) return

    const { width, height } = size
    const frame = requestAnimationFrame(() => {
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)

      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // An empty series must not leave the previous chart on screen.
      if (candles.length === 0) {
        ctx.fillStyle = darkTheme.background
        ctx.fillRect(0, 0, width, height)
        return
      }

      const plot = plotRect(width, height)
      const visible = candles.slice(range.from, range.to)
      const extent = scalePriceExtent(priceExtent(visible), priceZoom)
      const first = candles[range.from]
      const last = candles[range.to - 1]
      const span = first && last ? last.time - first.time : 0

      renderChart(ctx, {
        width,
        height,
        plot,
        candles,
        from: range.from,
        to: range.to,
        extent,
        priceTicks: niceTicks(extent.min, extent.max, 8),
        timeLabel: (time) => formatAxisTime(time, span),
        overlays,
        studies,
        countdown,
        hover,
        theme: darkTheme,
      })
    })

    return () => cancelAnimationFrame(frame)
  }, [candles, size, hover, range.from, range.to, overlays, studies, countdown, priceZoom])

  const ariaLabel = useMemo(() => {
    if (!lastCandle) return 'Candlestick chart with no data'
    return `Candlestick chart, ${visibleBars(range)} of ${candles.length} bars visible. Last close ${lastCandle.close.toFixed(2)}.`
  }, [candles.length, lastCandle, range])

  function handleWheel(event: WheelEvent<HTMLCanvasElement>) {
    if (candles.length === 0) return

    const bounds = event.currentTarget.getBoundingClientRect()
    const plot = plotRect(bounds.width, bounds.height)
    wheelRef.current += wheelDeltaPixels(event)
    const step = wheelRef.current
    if (Math.abs(step) < 25) return
    wheelRef.current = 0

    // The price gutter scales vertically; everywhere else scales time.
    if (event.clientX - bounds.left > plot.x + plot.width) {
      // deltaY > 0 (scroll down) zooms out, like other charting tools.
      onPriceZoomChange?.(clampPriceZoom(priceZoom * Math.exp(-step * 0.0015)))
      return
    }

    const anchor = xToIndex(event.clientX - bounds.left, range.from, range.to, plot)
    const factor = Math.exp(step * 0.0015)
    emitRange(zoomViewport(range, factor, anchor, candles.length))
  }

  function axisAt(x: number, y: number, plot: PlotRect): Axis | null {
    // The corner belongs to the price axis: it is the gutter that is always
    // visible on the right.
    if (x > plot.x + plot.width) return 'price'
    if (y > plot.y + plot.height) return 'time'
    return null
  }

  function beginPan(pointerId: number, clientX: number) {
    const current = latestRangeRef.current
    panRef.current = {
      pointerId,
      startX: clientX,
      from: current.from,
      count: visibleBars(current),
    }
  }

  function beginPinch(bounds: DOMRect) {
    const [first, second] = [...pointersRef.current.values()]
    if (!first || !second) return

    const current = latestRangeRef.current
    const plot = plotRect(bounds.width, bounds.height)
    const centerX = (first.x + second.x) / 2 - bounds.left
    pinchRef.current = {
      startDistance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
      anchor: xToIndex(centerX, current.from, current.to, plot),
      viewport: current,
    }
    panRef.current = null
    setHover(null)
    onHoverChange?.(null)
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (candles.length === 0) return

    // A touch drag has no hover of its own; do not leave a mouse crosshair on
    // a hybrid device stuck where the last mouse move ended.
    if (event.pointerType === 'touch') {
      setHover(null)
      onHoverChange?.(null)
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    const plot = plotRect(bounds.width, bounds.height)
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    const axis = axisAt(x, y, plot)

    if (axis) {
      event.currentTarget.setPointerCapture(event.pointerId)
      // The axis gesture owns the scale now; a pan or pinch started by another
      // finger must not keep its stale baseline.
      panRef.current = null
      pinchRef.current = null
      const current = latestRangeRef.current
      axisRef.current = {
        pointerId: event.pointerId,
        axis,
        startX: event.clientX,
        startY: event.clientY,
        timeStart: current,
        priceStart: priceZoom,
        anchor: xToIndex(
          Math.min(Math.max(x, plot.x), plot.x + plot.width),
          current.from,
          current.to,
          plot,
        ),
      }
      return
    }

    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    event.currentTarget.setPointerCapture(event.pointerId)

    if (pointersRef.current.size === 1) {
      pinchRef.current = null
      beginPan(event.pointerId, event.clientX)
    } else {
      beginPinch(bounds)
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const axis = axisRef.current
    if (axis && axis.pointerId === event.pointerId) {
      if (axis.axis === 'time') {
        // Pulling the time axis to the right widens the visible range, i.e.
        // zooms out; pulling it left zooms in.
        const factor = timeAxisZoomFactor(event.clientX - axis.startX)
        emitRange(zoomViewport(axis.timeStart, factor, axis.anchor, candles.length))
      } else {
        // Pulling the price axis down stretches price, i.e. zooms in.
        const zoom = axis.priceStart * Math.exp((event.clientY - axis.startY) * AXIS_ZOOM_PER_PIXEL)
        onPriceZoomChange?.(clampPriceZoom(zoom))
      }
      return
    }

    const pointers = pointersRef.current
    if (pointers.has(event.pointerId)) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    const plot = plotRect(bounds.width, bounds.height)

    const pinch = pinchRef.current
    if (pinch && pointers.size >= 2) {
      const [first, second] = [...pointers.values()]
      if (first && second) {
        const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y))
        const factor = pinchFactor(pinch.startDistance, distance)
        // Track the fingers' current midpoint, not the one from pointer-down:
        // an asymmetric spread should slide the chart with it.
        const midpoint = (first.x + second.x) / 2 - bounds.left
        const ratio = plot.width > 0 ? (midpoint - plot.x) / plot.width : 0.5
        emitRange(
          zoomViewportAround(pinch.viewport, factor, pinch.anchor, ratio, candles.length),
        )
      }
      return
    }

    const pan = panRef.current
    let visible = range
    if (pan && pan.pointerId === event.pointerId && pointers.size === 1) {
      // Real bar slot, not a 1px floor: hundreds of bars means sub-pixel slots.
      const slot = plot.width > 0 ? plot.width / pan.count : 1
      const deltaBars = -(event.clientX - pan.startX) / slot
      visible = panViewport({ from: pan.from, to: pan.from + pan.count }, deltaBars, candles.length)
      emitRange(visible)
    }

    // A finger has no hover: the crosshair would stick where the drag ended.
    // A pen still aims at the chart and must keep its crosshair.
    if (event.pointerType === 'touch') return

    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    const inside =
      x >= plot.x && x <= plot.x + plot.width && y >= plot.y && y <= plot.y + plot.height

    if (!inside) {
      setHover(null)
      onHoverChange?.(null)
      return
    }

    setHover({ x, y })
    const index = xToIndex(x, visible.from, visible.to, plot)
    const candle = candles[index]
    onHoverChange?.(candle ? { index, candle } : null)
  }

  function endPointer(event: PointerEvent<HTMLCanvasElement>) {
    const axis = axisRef.current
    if (axis && axis.pointerId === event.pointerId) {
      axisRef.current = null
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }

      // Another finger may still be down: resume from the scale the axis just
      // produced instead of the baseline it had before the axis gesture.
      panRef.current = null
      pinchRef.current = null
      if (pointersRef.current.size >= 2) {
        beginPinch(event.currentTarget.getBoundingClientRect())
      } else {
        const remaining = [...pointersRef.current.entries()][0]
        if (remaining) beginPan(remaining[0], remaining[1].x)
      }
      return
    }

    pointersRef.current.delete(event.pointerId)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    if (pinchRef.current) {
      // Rebuild the gesture from whatever is still down. Two remaining fingers
      // keep pinching; one continues as a pan where it is now.
      pinchRef.current = null
      panRef.current = null
      if (pointersRef.current.size >= 2) {
        beginPinch(event.currentTarget.getBoundingClientRect())
      } else {
        const remaining = [...pointersRef.current.entries()][0]
        if (remaining) beginPan(remaining[0], remaining[1].x)
      }
      return
    }

    if (pointersRef.current.size === 0) panRef.current = null
  }

  function handlePointerUp(event: PointerEvent<HTMLCanvasElement>) {
    endPointer(event)
  }

  function handlePointerCancel(event: PointerEvent<HTMLCanvasElement>) {
    endPointer(event)
    if (pointersRef.current.size === 0) {
      setHover(null)
      onHoverChange?.(null)
    }
  }

  function handlePointerLeave() {
    if (pointersRef.current.size > 0) return
    setHover(null)
    onHoverChange?.(null)
  }

  return (
    <div className="chart-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="chart-canvas"
        role="img"
        aria-label={ariaLabel}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      />
    </div>
  )
}

/** `deltaY` is pixels, lines or pages depending on `deltaMode`; normalize to pixels. */
function wheelDeltaPixels(event: WheelEvent<HTMLCanvasElement>): number {
  const PIXELS_PER_LINE = 16
  const PIXELS_PER_PAGE = 400

  if (event.deltaMode === 1) return event.deltaY * PIXELS_PER_LINE
  if (event.deltaMode === 2) return event.deltaY * PIXELS_PER_PAGE
  return event.deltaY
}
