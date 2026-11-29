import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { darkTheme, renderChart, type OverlaySeries } from '../chart/render'
import { plotRect } from '../chart/layout'
import { niceTicks, priceExtent, visibleRange, xToIndex } from '../chart/scales'
import type { Candle, Viewport } from '../chart/types'
import { panViewport, visibleBars, zoomViewport } from '../chart/viewport'
import { formatAxisTime } from '../lib/format'
import './CandlestickChart.css'

export interface HoverInfo {
  index: number
  candle: Candle
}

interface CandlestickChartProps {
  candles: readonly Candle[]
  range: Viewport
  overlays?: readonly OverlaySeries[]
  /** Time left in the current candle, shown under the live price tag. */
  countdown?: string
  onRangeChange?: (next: Viewport) => void
  onHoverChange?: (hover: HoverInfo | null) => void
}

export function CandlestickChart({
  candles,
  range: requestedRange,
  overlays = [],
  countdown,
  onRangeChange,
  onHoverChange,
}: CandlestickChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const dragRef = useRef<{ startX: number; from: number; count: number } | null>(null)
  /** Trackpads emit many tiny deltas; one zoom step per normalized threshold. */
  const wheelRef = useRef(0)

  const range = visibleRange(candles.length, requestedRange)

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
      const extent = priceExtent(visible)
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
        countdown,
        hover,
        theme: darkTheme,
      })
    })

    return () => cancelAnimationFrame(frame)
  }, [candles, size, hover, range.from, range.to, overlays, countdown])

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

    const anchor = xToIndex(event.clientX - bounds.left, range.from, range.to, plot)
    // deltaY > 0 (scroll down) zooms out, like other charting tools.
    const factor = Math.exp(step * 0.0015)
    onRangeChange?.(zoomViewport(range, factor, anchor, candles.length))
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const plot = plotRect(bounds.width, bounds.height)

    const drag = dragRef.current
    let visible = range
    if (drag) {
      // Real bar slot, not a 1px floor: hundreds of bars means sub-pixel slots.
      const slot = plot.width > 0 ? plot.width / drag.count : 1
      const deltaBars = -(event.clientX - drag.startX) / slot
      visible = panViewport(
        { from: drag.from, to: drag.from + drag.count },
        deltaBars,
        candles.length,
      )
      onRangeChange?.(visible)
    }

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

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (candles.length === 0) return

    dragRef.current = {
      startX: event.clientX,
      from: range.from,
      count: visibleBars(range),
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handlePointerUp(event: PointerEvent<HTMLCanvasElement>) {
    dragRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  function handlePointerLeave() {
    dragRef.current = null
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
