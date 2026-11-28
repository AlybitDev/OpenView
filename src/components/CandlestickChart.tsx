import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Candle } from '../chart/types'
import { darkTheme, renderChart } from '../chart/render'
import { niceTicks, priceExtent, visibleRange, xToIndex, type PlotRect } from '../chart/scales'
import { formatAxisTime } from '../lib/format'
import './CandlestickChart.css'

const AXIS_WIDTH = 76
const AXIS_HEIGHT = 26
const PADDING_TOP = 12
const PADDING_LEFT = 12

export interface HoverInfo {
  index: number
  candle: Candle
}

interface CandlestickChartProps {
  candles: readonly Candle[]
  onHoverChange?: (hover: HoverInfo | null) => void
}

export function CandlestickChart({ candles, onHoverChange }: CandlestickChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const element = wrapRef.current
    if (!element) return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      setSize((current) =>
        current.width === width && current.height === height ? current : { width, height },
      )
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const lastCandle = candles[candles.length - 1]
  const canRender = candles.length > 1 && size.width > 2 && size.height > 2

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !canRender) return

    const { width, height } = size
    const frame = requestAnimationFrame(() => {
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)

      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const plot = plotRect(width, height)
      const range = visibleRange(candles.length, { from: 0, to: candles.length })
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
        priceTicks: niceTicks(extent.min, extent.max),
        timeLabel: (time) => formatAxisTime(time, span),
        hover,
        theme: darkTheme,
      })
    })

    return () => cancelAnimationFrame(frame)
  }, [candles, size, hover, canRender])

  const ariaLabel = useMemo(() => {
    if (!lastCandle) return 'Candlestick chart with no data'
    return `Candlestick chart, ${candles.length} bars. Last close ${lastCandle.close.toFixed(2)}.`
  }, [candles.length, lastCandle])

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    const plot = plotRect(bounds.width, bounds.height)

    const inside =
      x >= plot.x && x <= plot.x + plot.width && y >= plot.y && y <= plot.y + plot.height

    if (!inside) {
      setHover(null)
      onHoverChange?.(null)
      return
    }

    setHover({ x, y })
    const index = xToIndex(x, 0, candles.length, plot)
    const candle = candles[index]
    onHoverChange?.(candle ? { index, candle } : null)
  }

  function handlePointerLeave() {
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
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      />
      {!canRender && <p className="chart-empty">Loading chart…</p>}
    </div>
  )
}

function plotRect(width: number, height: number): PlotRect {
  return {
    x: PADDING_LEFT,
    y: PADDING_TOP,
    width: Math.max(0, width - AXIS_WIDTH - PADDING_LEFT),
    height: Math.max(0, height - AXIS_HEIGHT - PADDING_TOP),
  }
}
