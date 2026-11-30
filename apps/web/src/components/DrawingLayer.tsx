import type { Candle } from '@openview/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createDrawing,
  drawingToScreen,
  hitTest,
  hitTestAnchor,
  moveAnchor,
  removeDrawing,
  rayEnd,
  snapPrice,
  FIB_LEVELS,
  screenToDrawing,
  translateDrawing,
  type Drawing,
  type DrawingContext,
  type DrawingPoint,
} from '../chart/drawings'
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from '../chart/history'
import { plotRect } from '../chart/layout'
import { priceExtent, scalePriceExtent } from '../chart/scales'
import type { Viewport } from '../chart/types'
import { subscribeToDrawingCommands } from '../commands'
import { browserDrawingStore } from '../data/drawingStore'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { isEditableTarget } from '../lib/dom'
import './DrawingLayer.css'

export type Tool =
  | 'cursor'
  | 'select'
  | 'trendline'
  | 'horizontal'
  | 'horizontal-ray'
  | 'vertical'
  | 'ray'
  | 'rectangle'
  | 'fibonacci'

/** Tools that create a drawing when the pointer gesture ends. */
type DrawTool = Exclude<Tool, 'cursor' | 'select'>

export const DRAWING_COLOR = '#f0b90b'
const SELECTED_COLOR = '#e6edf3'

/** Drawn anchor radii; touch devices get larger dots to aim at. */
const ANCHOR_RADIUS = 3
const SELECTED_ANCHOR_RADIUS = 4
const TOUCH_ANCHOR_RADIUS = 6
const TOUCH_SELECTED_ANCHOR_RADIUS = 8

/** Hit slop in pixels. A fingertip needs far more than a mouse pointer. */
const ANCHOR_SLOP = 8
const TOUCH_ANCHOR_SLOP = 20
const BODY_SLOP = 6
const TOUCH_BODY_SLOP = 14

export interface DrawingLayerProps {
  candles: readonly Candle[]
  range: Viewport
  tool: Tool
  paneId: string
  seriesKey: string
  /** Snap anchors to the nearest OHLC value of the hovered bar. */
  magnet?: boolean
  /** Vertical scale multiplier; must match the chart's price axis. */
  priceZoom?: number
  /** Publishes the current drawing list, e.g. to the object tree. */
  onDrawingsChange?: (drawings: Drawing[]) => void
  /** Drawings are still in the store but not drawn or editable. */
  hidden?: boolean
  /** Drawings are visible but cannot be selected or moved. */
  locked?: boolean
  onToolDone: () => void
}

interface Preview {
  /** Tool that started the gesture: changing tools mid-drag must not change it. */
  kind: DrawTool
  start: DrawingPoint
  /** Pointer-down position in pixels: the click threshold must not use the
   *  rounded anchor, which can be half a slot away. */
  startX: number
  startY: number
  current: DrawingPoint
}

type DragMode = { kind: 'anchor'; anchor: number } | { kind: 'move' }

interface Drag {
  mode: DragMode
  /** Unsapped pointer-down position: drag deltas must not use the magnet. */
  startRaw: DrawingPoint
  original: Drawing
}

/**
 * Transparent canvas above the chart. Drawings live in data space (index, price)
 * so they stay anchored while the viewport pans and zooms. The layer owns the
 * drawing list, its undo history and the current selection.
 */
export function DrawingLayer({
  candles,
  range,
  tool,
  paneId,
  seriesKey,
  magnet = false,
  priceZoom = 1,
  onDrawingsChange,
  hidden = false,
  locked = false,
  onToolDone,
}: DrawingLayerProps) {
  const store = useMemo(() => browserDrawingStore(), [])
  const [history, setHistory] = useState(() => createHistory<Drawing[]>(store.load(seriesKey)))
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [preview, setPreview] = useState<Preview | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dragPreview, setDragPreview] = useState<Drawing | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const coarsePointer = useMediaQuery('(any-pointer: coarse)')

  const drawings = history.present

  useEffect(() => {
    store.save(seriesKey, drawings)
  }, [store, seriesKey, drawings])

  const onDrawingsChangeRef = useRef(onDrawingsChange)
  useEffect(() => {
    onDrawingsChangeRef.current = onDrawingsChange
  }, [onDrawingsChange])

  useEffect(() => {
    onDrawingsChangeRef.current?.(drawings)
  }, [drawings])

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
      extent: scalePriceExtent(priceExtent(visible), priceZoom),
      from: range.from,
      to: range.to,
    }
  }, [candles, range.from, range.to, size.width, size.height, priceZoom])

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
      if (hidden) return

      ctx.save()
      ctx.beginPath()
      ctx.rect(context.plot.x, context.plot.y, context.plot.width, context.plot.height)
      ctx.clip()

      const rendered = dragPreview
        ? drawings.map((drawing) => (drawing.id === dragPreview.id ? dragPreview : drawing))
        : drawings

      for (const drawing of rendered) {
        drawDrawing(ctx, drawing, context, {
          selected: drawing.id === selectedId && !preview,
          touch: coarsePointer,
        })
      }

      if (preview) {
        drawDrawing(
          ctx,
          {
            id: 'preview',
            kind: preview.kind,
            points: [preview.start, preview.current],
            color: DRAWING_COLOR,
          },
          context,
          { dashed: true },
        )
      }
      ctx.restore()
    })

    return () => cancelAnimationFrame(frame)
  }, [drawings, preview, dragPreview, selectedId, context, size, hidden, coarsePointer])

  const commit = (next: Drawing[]) => {
    setHistory((current) => pushHistory(current, next))
  }

  const clearInteraction = useCallback(() => {
    dragRef.current = null
    setDragPreview(null)
    setPreview(null)
  }, [])

  const undo = useCallback(() => {
    clearInteraction()
    setHistory((current) => undoHistory(current))
    setSelectedId(null)
  }, [clearInteraction])

  const redo = useCallback(() => {
    clearInteraction()
    setHistory((current) => redoHistory(current))
    setSelectedId(null)
  }, [clearInteraction])

  const clearAll = useCallback(() => {
    clearInteraction()
    setHistory((current) => {
      // Clearing an empty list would also discard a redo branch created by
      // undoing the last drawing away.
      if (current.present.length === 0) return current
      return pushHistory(current, [])
    })
    setSelectedId(null)
  }, [clearInteraction])

  const removeById = useCallback(
    (id: string) => {
      clearInteraction()
      setHistory((current) => {
        const next = removeDrawing(current.present, id)
        return next.length === current.present.length ? current : pushHistory(current, next)
      })
      setSelectedId((current) => (current === id ? null : current))
    },
    [clearInteraction],
  )

  useEffect(
    () =>
      subscribeToDrawingCommands((command) => {
        if (command.paneId !== paneId) return
        if (command.type === 'undo') undo()
        else if (command.type === 'redo') redo()
        else if (command.type === 'clearAll') clearAll()
        else removeById(command.id)
      }),
    [undo, redo, clearAll, removeById, paneId],
  )

  // A hidden or locked layer cannot keep a selection: the handles would be
  // invisible or refuse to move. The props change from outside, so this is one
  // of the cases where synchronising internal state in an effect is correct.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => {
    if (!locked && !hidden) return
    // oxlint-disable-next-line react/set-state-in-effect
    clearInteraction()
    // oxlint-disable-next-line react/set-state-in-effect
    setSelectedId(null)
  }, [locked, hidden, clearInteraction])

  const deleteSelected = useCallback(() => {
    if (!selectedId) return
    setHistory((current) => {
      const next = removeDrawing(current.present, selectedId)
      // Selection can be stale after an undo; committing a no-op would also
      // throw away the redo branch.
      return next.length === current.present.length ? current : pushHistory(current, next)
    })
    setSelectedId(null)
  }, [selectedId])
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return

      const modifier = event.metaKey || event.ctrlKey
      const key = event.key.toLowerCase()

      if (modifier && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if (modifier && key === 'y') {
        event.preventDefault()
        redo()
        return
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId && !locked && !hidden) {
        event.preventDefault()
        clearInteraction()
        deleteSelected()
        return
      }
      if (event.key === 'Escape') {
        clearInteraction()
        setSelectedId(null)
        onToolDone()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedId, onToolDone, clearInteraction, deleteSelected, undo, redo, locked, hidden])


  function toPoint(event: React.PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    const raw = screenToDrawing(x, y, context)
    const candle = candles[Math.round(raw.index)]
    const point = magnet && candle ? { ...raw, price: snapPrice(raw.price, candle) } : raw
    return { point, raw, x, y }
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if (tool === 'cursor' || candles.length === 0 || hidden || locked) return

    const { point, raw, x, y } = toPoint(event)
    event.currentTarget.setPointerCapture(event.pointerId)

    if (tool === 'select') {
      const screen = { x, y }
      const touch = event.pointerType === 'touch'
      const anchorSlop = touch ? TOUCH_ANCHOR_SLOP : ANCHOR_SLOP
      const bodySlop = touch ? TOUCH_BODY_SLOP : BODY_SLOP
      for (let index = drawings.length - 1; index >= 0; index -= 1) {
        const drawing = drawings[index]
        if (!drawing) continue

        const anchor = hitTestAnchor(drawing, screen, context, anchorSlop)
        if (anchor >= 0) {
          setSelectedId(drawing.id)
          dragRef.current = { mode: { kind: 'anchor', anchor }, startRaw: raw, original: drawing }
          return
        }
        if (hitTest(drawing, screen, context, bodySlop)) {
          setSelectedId(drawing.id)
          dragRef.current = { mode: { kind: 'move' }, startRaw: raw, original: drawing }
          return
        }
      }
      setSelectedId(null)
      return
    }

    if (tool === 'horizontal' || tool === 'horizontal-ray' || tool === 'vertical') {
      commit([...drawings, newDrawing(tool, [point])])
      onToolDone()
      return
    }

    setPreview({ kind: tool as DrawTool, start: point, startX: x, startY: y, current: point })
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (hidden || locked) return
    const drag = dragRef.current
    if (drag) {
      const { raw } = toPoint(event)
      setDragPreview(resolveDrag(drag, raw))
      return
    }
    if (!preview) return

    const { point } = toPoint(event)
    setPreview((current) => (current ? { ...current, current: point } : current))
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    const drag = dragRef.current
    if (drag) {
      const { raw } = toPoint(event)
      const next = resolveDrag(drag, raw)
      dragRef.current = null
      setDragPreview(null)

      if (!sameDrawing(next, drag.original)) {
        commit(drawings.map((drawing) => (drawing.id === next.id ? next : drawing)))
      }
      return
    }

    if (!preview) return

    const { point, x, y } = toPoint(event)
    const isClick = Math.hypot(x - preview.startX, y - preview.startY) < 5

    setPreview(null)
    if (isClick) return
    commit([...drawings, newDrawing(preview.kind, [preview.start, point])])
    onToolDone()
  }

  function newDrawing(kind: DrawTool, points: DrawingPoint[]): Drawing {
    return createDrawing(kind, points, { id: crypto.randomUUID(), color: DRAWING_COLOR })
  }

  function resolveDrag(drag: Drag, raw: DrawingPoint): Drawing {
    const deltaIndex = raw.index - drag.startRaw.index
    const deltaPrice = raw.price - drag.startRaw.price

    if (drag.mode.kind === 'anchor') {
      const anchor = drag.original.points[drag.mode.anchor]
      if (!anchor) return drag.original
      // A click without movement must not re-snap an off-magnet anchor.
      if (deltaIndex === 0 && deltaPrice === 0) return drag.original

      // Deltas come from the unsnapped pointer, so the anchor cannot jump just
      // because its own start snapped to a different OHLC level than the target.
      const index = anchor.index + deltaIndex
      const movedPrice = anchor.price + deltaPrice
      const candle = candles[Math.round(index)]
      const price = magnet && candle ? snapPrice(movedPrice, candle) : movedPrice
      return moveAnchor(drag.original, drag.mode.anchor, { index, price })
    }

    // Translating a whole shape keeps its geometry: snapping one anchor would
    // distort it.
    return translateDrawing(drag.original, deltaIndex, deltaPrice)
  }

  return (
    <div
      className={[
        'drawing-layer',
        tool === 'cursor' ? '' : 'is-active',
        tool === 'select' ? 'is-selecting' : '',
        hidden ? 'is-hidden' : '',
        locked ? 'is-locked' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      ref={wrapRef}
    >
      <canvas
        ref={canvasRef}
        className="drawing-canvas"
        aria-hidden="true"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={clearInteraction}
      />
    </div>
  )
}

function sameDrawing(a: Drawing, b: Drawing): boolean {
  if (a.kind !== b.kind || a.points.length !== b.points.length) return false
  return a.points.every((point, index) => {
    const other = b.points[index]
    return other !== undefined && point.index === other.index && point.price === other.price
  })
}

function drawDrawing(
  ctx: CanvasRenderingContext2D,
  drawing: Drawing,
  context: DrawingContext,
  options: { dashed?: boolean; selected?: boolean; touch?: boolean } = {},
): void {
  const [start, end] = drawing.points
  if (!start) return

  const a = drawingToScreen(start, context)
  const colour = options.selected ? SELECTED_COLOR : drawing.color
  ctx.strokeStyle = colour
  ctx.fillStyle = colour
  ctx.lineWidth = options.selected ? 2 : 1.5
  ctx.setLineDash(options.dashed ? [5, 4] : [])

  if (drawing.kind === 'horizontal') {
    ctx.beginPath()
    ctx.moveTo(context.plot.x, a.y)
    ctx.lineTo(context.plot.x + context.plot.width, a.y)
    ctx.stroke()
  } else if (drawing.kind === 'horizontal-ray') {
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(context.plot.x + context.plot.width, a.y)
    ctx.stroke()
  } else if (drawing.kind === 'vertical') {
    ctx.beginPath()
    ctx.moveTo(a.x, context.plot.y)
    ctx.lineTo(a.x, context.plot.y + context.plot.height)
    ctx.stroke()
  } else if (!end) {
    return
  } else {
    const b = drawingToScreen(end, context)

    switch (drawing.kind) {
      case 'ray': {
        const tip = rayEnd(a, b, context.plot)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(tip.x, tip.y)
        ctx.stroke()
        break
      }
      case 'rectangle': {
        const x = Math.min(a.x, b.x)
        const y = Math.min(a.y, b.y)
        const width = Math.abs(b.x - a.x)
        const height = Math.abs(b.y - a.y)

        ctx.save()
        ctx.globalAlpha = 0.12
        ctx.fillRect(x, y, width, height)
        ctx.restore()
        ctx.strokeRect(x, y, width, height)
        break
      }
      case 'fibonacci': {
        ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        for (const level of FIB_LEVELS) {
          const y = a.y + (b.y - a.y) * level
          ctx.beginPath()
          ctx.moveTo(context.plot.x, y)
          ctx.lineTo(context.plot.x + context.plot.width, y)
          ctx.stroke()
          ctx.fillText(`${(level * 100).toFixed(1)}%`, context.plot.x + 4, y - 2)
        }
        break
      }
      default: {
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }
    }
  }

  ctx.setLineDash([])
  if (options.dashed) return

  ctx.fillStyle = colour
  const radius = options.touch
    ? options.selected
      ? TOUCH_SELECTED_ANCHOR_RADIUS
      : TOUCH_ANCHOR_RADIUS
    : options.selected
      ? SELECTED_ANCHOR_RADIUS
      : ANCHOR_RADIUS
  for (const point of drawing.points) {
    const screen = drawingToScreen(point, context)
    ctx.beginPath()
    ctx.arc(screen.x, screen.y, radius, 0, Math.PI * 2)
    ctx.fill()
  }
}
