import type { Candle } from '@openview/shared'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  createDrawing,
  drawingToScreen,
  screenToDrawing,
  type Drawing,
  type DrawingContext,
  type DrawingPoint,
} from '../chart/drawings'
import { plotRect } from '../chart/layout'
import { priceExtent } from '../chart/scales'
import type { Viewport } from '../chart/types'
import { browserDrawingStore } from '../data/drawingStore'
import './DrawingLayer.css'

export type Tool = 'cursor' | 'trendline' | 'horizontal'

export const DRAWING_COLOR = '#f0b90b'

interface DrawingLayerProps {
  candles: readonly Candle[]
  range: Viewport
  tool: Tool
  seriesKey: string
  /** Bumped by the Clear button; resets this layer without touching storage. */
  clearToken: number
  onToolDone: () => void
}

interface Preview {
  start: DrawingPoint
  /** Pointer-down position in pixels: the click threshold must not use the
   *  rounded anchor, which can be half a slot away. */
  startX: number
  startY: number
  current: DrawingPoint
}

/**
 * Transparent canvas above the chart. Drawings live in data space (index, price)
 * so they stay anchored while the viewport pans and zooms.
 */
export function DrawingLayer({
  candles,
  range,
  tool,
  seriesKey,
  clearToken,
  onToolDone,
}: DrawingLayerProps) {
  const store = useMemo(() => browserDrawingStore(), [])
  const [drawings, setDrawings] = useState<Drawing[]>(() => store.load(seriesKey))
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [preview, setPreview] = useState<Preview | null>(null)
  const [seenClear, setSeenClear] = useState(clearToken)
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  // Reset during render rather than in an effect: a failed storage write must
  // not resurrect the drawings we just cleared.
  if (clearToken !== seenClear) {
    setSeenClear(clearToken)
    setDrawings([])
  }

  useEffect(() => {
    store.save(seriesKey, drawings)
  }, [store, seriesKey, drawings])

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

  const context = useMemo<DrawingContext>(() => {
    const visible = candles.slice(range.from, range.to)
    return {
      plot: plotRect(size.width, size.height),
      extent: priceExtent(visible),
      from: range.from,
      to: range.to,
    }
  }, [candles, range.from, range.to, size.width, size.height])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || size.width < 2 || size.height < 2) return

    const frame = requestAnimationFrame(() => {
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.round(size.width * dpr)
      canvas.height = Math.round(size.height * dpr)

      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, size.width, size.height)

      ctx.save()
      ctx.beginPath()
      ctx.rect(context.plot.x, context.plot.y, context.plot.width, context.plot.height)
      ctx.clip()

      for (const drawing of drawings) {
        drawPossiblyPartial(ctx, drawing, context, false)
      }
      if (preview) {
        drawPossiblyPartial(
          ctx,
          { id: 'preview', kind: 'trendline', points: [preview.start, preview.current], color: DRAWING_COLOR },
          context,
          true,
        )
      }
      ctx.restore()
    })

    return () => cancelAnimationFrame(frame)
  }, [drawings, preview, context, size])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setPreview(null)
      onToolDone()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onToolDone])

  function toPoint(event: React.PointerEvent<HTMLCanvasElement>): { point: DrawingPoint; x: number; y: number } {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    return { point: screenToDrawing(x, y, context), x, y }
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (tool === 'cursor' || candles.length === 0) return

    const { point, x, y } = toPoint(event)
    event.currentTarget.setPointerCapture(event.pointerId)

    if (tool === 'horizontal') {
      commit([point])
      return
    }
    setPreview({ start: point, startX: x, startY: y, current: point })
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!preview) return
    const { point } = toPoint(event)
    setPreview((current) => (current ? { ...current, current: point } : current))
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!preview) return

    const { point, x, y } = toPoint(event)
    const isClick = Math.hypot(x - preview.startX, y - preview.startY) < 5

    setPreview(null)
    if (isClick) return
    commit([preview.start, point])
  }

  function commit(points: DrawingPoint[]) {
    const drawing = createDrawing(tool === 'horizontal' ? 'horizontal' : 'trendline', points, {
      id: crypto.randomUUID(),
      color: DRAWING_COLOR,
    })
    setDrawings((current) => [...current, drawing])
    onToolDone()
  }

  return (
    <div className={`drawing-layer${tool === 'cursor' ? '' : ' is-active'}`} ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="drawing-canvas"
        aria-hidden="true"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      />
    </div>
  )
}

function drawPossiblyPartial(
  ctx: CanvasRenderingContext2D,
  drawing: Drawing,
  context: DrawingContext,
  dashed: boolean,
): void {
  const [start, end] = drawing.points
  if (!start) return

  const a = drawingToScreen(start, context)
  ctx.strokeStyle = drawing.color
  ctx.lineWidth = 1.5
  ctx.setLineDash(dashed ? [5, 4] : [])

  ctx.beginPath()
  if (drawing.kind === 'horizontal') {
    ctx.moveTo(context.plot.x, a.y)
    ctx.lineTo(context.plot.x + context.plot.width, a.y)
  } else if (end) {
    const b = drawingToScreen(end, context)
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
  } else {
    return
  }
  ctx.stroke()
  ctx.setLineDash([])

  if (dashed) return
  ctx.fillStyle = drawing.color
  for (const point of drawing.points) {
    const screen = drawingToScreen(point, context)
    ctx.beginPath()
    ctx.arc(screen.x, screen.y, 3, 0, Math.PI * 2)
    ctx.fill()
  }
}
