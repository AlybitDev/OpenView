import type { Candle } from '@openview/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  angleBetween,
  createDrawing,
  disjointChannelBand,
  disjointChannelEnd,
  disjointChannelScreens,
  drawingAnchors,
  drawingToScreen,
  flatTopBottomScreens,
  hitTest,
  hitTestAnchor,
  lineSpan,
  measureBetween,
  moveAnchor,
  parallelChannelLine,
  pitchforkScreens,
  rebaseDrawings,
  regressionChannelScreens,
  removeDrawing,
  rayEnd,
  snapPrice,
  stampDrawingTimes,
  FIB_LEVELS,
  screenToDrawing,
  translateDrawing,
  WEAK_MAGNET_PX,
  type Drawing,
  type DrawingContext,
  type DrawingPoint,
  type MagnetMode,
} from '../chart/drawings'
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from '../chart/history'
import { cancelAction, channelAnchor, isDrag } from '../chart/gestures'
import { plotRect, studyLayout } from '../chart/layout'
import { priceExtent, scalePriceExtent } from '../chart/scales'
import type { Viewport } from '../chart/types'
import { subscribeToDrawingCommands } from '../commands'
import { browserDrawingStore } from '../data/drawingStore'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { isEditableTarget } from '../lib/dom'
import { formatPercent, formatSignedAdaptive } from '../lib/format'
import './DrawingLayer.css'

export type Tool =
  | 'cursor'
  | 'select'
  | 'measure'
  | 'eraser'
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

/** Tools that create drawings from pointer gestures. */
type DrawTool = Exclude<Tool, 'cursor' | 'select' | 'measure' | 'eraser'>

/** Tools that collect three clicks before committing. */
const THREE_CLICK_TOOLS: ReadonlySet<DrawTool> = new Set([
  'parallel-channel',
  'flat-top-bottom',
  'disjoint-channel',
  'pitchfork',
  'schiff-pitchfork',
])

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
  magnet?: MagnetMode
  /** Vertical scale multiplier; must match the chart's price axis. */
  priceZoom?: number
  /** Lower study panes that shrink the price area the drawings live in. */
  studyCount?: number
  /** Publishes the current drawing list, e.g. to the object tree. */
  onDrawingsChange?: (drawings: Drawing[]) => void
  /** Drawings are still in the store but not drawn or editable. */
  hidden?: boolean
  /** Drawings are visible but cannot be selected or moved. */
  locked?: boolean
  /** The user placed a shape; the app may keep the tool or return to the cursor. */
  onToolDone: () => void
  /** The user cancelled (Escape); always leaves the drawing tool. */
  onToolCancel: () => void
}

interface Preview {
  /** Tool that started the gesture: changing tools mid-drag must not change it. */
  kind: DrawTool
  /** Anchors committed by earlier clicks; a two-point tool starts with one. */
  anchors: DrawingPoint[]
  /** Pointer-down position in pixels: the click threshold must not use the
   *  rounded anchor, which can be half a slot away. */
  startX: number
  startY: number
  /** Latest pointer position in pixels, for the same raw click threshold. */
  currentX: number
  currentY: number
  current: DrawingPoint
}

type DragMode = { kind: 'anchor'; anchor: number } | { kind: 'move' }

/** A live ruler span; not persisted because it is a read of the chart, not an object. */
interface Measure {
  start: DrawingPoint
  current: DrawingPoint
}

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
  magnet = 'off',
  priceZoom = 1,
  studyCount = 0,
  onDrawingsChange,
  hidden = false,
  locked = false,
  onToolDone,
  onToolCancel,
}: DrawingLayerProps) {
  const store = useMemo(() => browserDrawingStore(), [])
  const [history, setHistory] = useState(() =>
    createHistory<Drawing[]>(rebaseDrawings(store.load(seriesKey), candles)),
  )
  /** A rebase moved indices without a user edit; do not rewrite the series. */
  const skipNextSaveRef = useRef(false)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [preview, setPreview] = useState<Preview | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dragPreview, setDragPreview] = useState<Drawing | null>(null)
  const [measure, setMeasure] = useState<Measure | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const erasingRef = useRef(false)
  const measuringRef = useRef(false)
  /** The pointer that owns the current gesture; other pointers are ignored. */
  const activePointerRef = useRef<number | null>(null)
  /** A two-point preview is waiting for its second click, not a held drag. */
  const awaitingSecondClickRef = useRef(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const coarsePointer = useMediaQuery('(any-pointer: coarse)')

  const drawings = history.present

  useEffect(() => {
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false
      return
    }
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
      plot: studyLayout(plotRect(size.width, size.height), studyCount).main,
      extent: scalePriceExtent(priceExtent(visible), priceZoom),
      from: range.from,
      to: range.to,
      barCount: candles.length,
      closeAt: (index) => candles[Math.round(index)]?.close,
    }
  }, [candles, range.from, range.to, size.width, size.height, priceZoom, studyCount])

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
            points: [...preview.anchors, preview.current],
            color: DRAWING_COLOR,
          },
          context,
          { dashed: true },
        )
      }

      if (measure) drawMeasure(ctx, measure, context, coarsePointer)
      ctx.restore()
    })

    return () => cancelAnimationFrame(frame)
  }, [drawings, preview, dragPreview, selectedId, context, size, hidden, coarsePointer, measure])

  const commit = (next: Drawing[]) => {
    const stamped = next.map((drawing) => stampDrawingTimes(drawing, candles))
    setHistory((current) => pushHistory(current, stamped))
  }

  const clearInteraction = useCallback(() => {
    dragRef.current = null
    erasingRef.current = false
    measuringRef.current = false
    activePointerRef.current = null
    awaitingSecondClickRef.current = false
    setDragPreview(null)
    setPreview(null)
    setMeasure(null)
  }, [])

  // A range preset can prepend months of candles. Anchors keep their candle
  // times, so the whole undo stack is rebased instead of drifting with the
  // shifted indices. New bars appended live keep the first time unchanged.
  const firstCandleTime = candles[0]?.time
  const firstCandleTimeRef = useRef(firstCandleTime)
  useEffect(() => {
    if (firstCandleTimeRef.current === firstCandleTime) return
    firstCandleTimeRef.current = firstCandleTime
    clearInteraction()
    skipNextSaveRef.current = true
    // oxlint-disable-next-line react/set-state-in-effect
    setHistory((current) => ({
      past: current.past.map((entry) => rebaseDrawings(entry, candles)),
      present: rebaseDrawings(current.present, candles),
      future: current.future.map((entry) => rebaseDrawings(entry, candles)),
    }))
  }, [firstCandleTime, candles, clearInteraction])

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

  // The eraser and ruler are transient: leaving the tool drops the state they
  // own. Selection survives a tool change, so this is narrower than the reset
  // above. A multi-click preview also belongs to the tool that started it.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (tool !== 'measure') setMeasure(null)
    if (tool !== 'eraser') erasingRef.current = false
    if (tool !== 'measure') measuringRef.current = false
    awaitingSecondClickRef.current = false
    // oxlint-disable-next-line react/set-state-in-effect
    setPreview((current) => (current && current.kind !== tool ? null : current))
  }, [tool])

  // iOS Safari can claim a touch drag even with `touch-action: none`, firing
  // `pointercancel` mid-gesture and dropping the preview. React's synthetic
  // touch handlers are passive, so a native listener is the only place
  // preventDefault is honoured. With the cursor tool the canvas is not
  // pointer-interactive and the chart keeps its own touch gestures.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || tool === 'cursor' || hidden || locked) return

    function keepGesture(event: TouchEvent) {
      event.preventDefault()
    }

    canvas.addEventListener('touchstart', keepGesture, { passive: false })
    canvas.addEventListener('touchmove', keepGesture, { passive: false })
    return () => {
      canvas.removeEventListener('touchstart', keepGesture)
      canvas.removeEventListener('touchmove', keepGesture)
    }
  }, [tool, hidden, locked])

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
        onToolCancel()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedId, onToolCancel, clearInteraction, deleteSelected, undo, redo, locked, hidden])


  function applyMagnet(price: number, candle: Candle | undefined): number {
    if (magnet === 'off' || !candle) return price
    const span = context.extent.max - context.extent.min
    const tolerance =
      magnet === 'weak'
        ? (span / Math.max(1, context.plot.height)) * WEAK_MAGNET_PX
        : Infinity
    return snapPrice(price, candle, tolerance)
  }

  function toPoint(event: React.PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    const raw = screenToDrawing(x, y, context)
    const candle = candles[Math.round(raw.index)]
    return { point: { ...raw, price: applyMagnet(raw.price, candle) }, raw, x, y }
  }

  /** Delete the topmost drawing under a pixel position. Used by the eraser. */
  function eraseAt(x: number, y: number, pointerType: string) {
    const tolerance = pointerType === 'touch' ? TOUCH_BODY_SLOP : BODY_SLOP
    const screen = { x, y }
    for (let index = drawings.length - 1; index >= 0; index -= 1) {
      const drawing = drawings[index]
      if (!drawing) continue
      if (!hitTest(drawing, screen, context, tolerance)) continue

      setHistory((current) => {
        const next = removeDrawing(current.present, drawing.id)
        return next.length === current.present.length ? current : pushHistory(current, next)
      })
      setSelectedId((current) => (current === drawing.id ? null : current))
      return
    }
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    // Placement is a primary mouse/pen/touch action; a right-click or a
    // second pointer must not start or finish a shape.
    if (event.button !== 0) return
    if (!event.isPrimary) return
    if (activePointerRef.current !== null) return
    if (tool === 'cursor' || candles.length === 0 || hidden || locked) return

    const { point, raw, x, y } = toPoint(event)
    // The canvas covers the study panes too. Tools that create or erase
    // drawings only apply to the price area; a click below it is not a chart
    // gesture. Selection still handles the click so it can clear a selection.
    const { plot } = context
    const inPlot =
      x >= plot.x && x <= plot.x + plot.width && y >= plot.y && y <= plot.y + plot.height
    if (tool !== 'select' && !inPlot) return

    // Touch gestures on the drawing layer belong to the tool: stop Safari
    // from reading the drag as a scroll before it fires pointercancel.
    if (event.pointerType === 'touch') event.preventDefault()

    event.currentTarget.setPointerCapture(event.pointerId)
    activePointerRef.current = event.pointerId

    if (preview && THREE_CLICK_TOOLS.has(preview.kind)) {
      // Multi-click tool: each press adds the next anchor, and the third one
      // commits. No click-threshold logic, so a drag-and-release also works.
      const step = channelAnchor(preview.anchors, point)
      if (!step.complete) {
        setPreview({
          ...preview,
          anchors: step.anchors,
          current: point,
          currentX: x,
          currentY: y,
        })
        return
      }
      const anchors = step.anchors
      // The flat boundary ignores its anchor's time, so snap its price to the
      // candle at the trend midpoint. Snapping to the hovered candle would let
      // strong magnet set different levels for the same raw price depending on
      // where the third click landed horizontally.
      if (preview.kind === 'flat-top-bottom') {
        const start = anchors[0]
        const end = anchors[1]
        if (start && end) {
          const index = (start.index + end.index) / 2
          anchors[2] = {
            index: point.index,
            price: applyMagnet(raw.price, candles[Math.round(index)]),
          }
        }
      }
      setPreview(null)
      awaitingSecondClickRef.current = false
      commit([...drawings, newDrawing(preview.kind, anchors)])
      onToolDone()
      return
    }

    if (preview) {
      // A two-point tool whose first point was clicked: this press finishes
      // the shape. Repeating the same point cancels it instead of leaving a
      // zero-length drawing.
      const kind = preview.kind
      const commits = isDrag({ x: preview.startX, y: preview.startY }, { x, y })
      setPreview(null)
      awaitingSecondClickRef.current = false
      if (!commits) return
      commit([...drawings, newDrawing(kind, [...preview.anchors, point])])
      onToolDone()
      return
    }

    if (tool === 'select') {
      // A study pane is outside the drawings, so a click there just clears the
      // selection instead of hit-testing shapes whose bodies are clipped above.
      if (!inPlot) {
        setSelectedId(null)
        return
      }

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

    if (
      tool === 'horizontal' ||
      tool === 'horizontal-ray' ||
      tool === 'vertical' ||
      tool === 'crossline'
    ) {
      commit([...drawings, newDrawing(tool, [point])])
      onToolDone()
      return
    }

    if (tool === 'eraser') {
      erasingRef.current = true
      eraseAt(x, y, event.pointerType)
      return
    }

    if (tool === 'measure') {
      measuringRef.current = true
      setMeasure({ start: point, current: point })
      return
    }

    setPreview({
      kind: tool as DrawTool,
      anchors: [point],
      startX: x,
      startY: y,
      currentX: x,
      currentY: y,
      current: point,
    })
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!event.isPrimary) return
    if (activePointerRef.current !== null && event.pointerId !== activePointerRef.current) return
    if (hidden || locked) return

    if (erasingRef.current) {
      const { x, y } = toPoint(event)
      eraseAt(x, y, event.pointerType)
      return
    }

    if (measuringRef.current && measure) {
      const { point } = toPoint(event)
      setMeasure((current) => (current ? { ...current, current: point } : current))
      return
    }

    const drag = dragRef.current
    if (drag) {
      const { raw } = toPoint(event)
      setDragPreview(resolveDrag(drag, raw))
      return
    }
    if (!preview) return

    const { point, x, y } = toPoint(event)
    setPreview((current) =>
      current ? { ...current, current: point, currentX: x, currentY: y } : current,
    )
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.pointerId !== activePointerRef.current) return
    activePointerRef.current = null
    if (erasingRef.current) {
      erasingRef.current = false
      return
    }

    // The ruler stays on screen after release so the numbers can be read; a
    // new measurement or leaving the tool replaces it. Only the gesture may
    // move the endpoint, so hovering afterwards leaves it fixed.
    if (measure && measuringRef.current) {
      measuringRef.current = false
      const { point } = toPoint(event)
      setMeasure((current) => (current ? { ...current, current: point } : current))
      return
    }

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

    // An armed preview waits for a press; a release must not finish it. That
    // matters when the press was rejected outside the price area (for example
    // on a study pane) and the pointer then travelled back into the plot.
    if (awaitingSecondClickRef.current) return

    // Channels commit on the third press, not on release.
    if (THREE_CLICK_TOOLS.has(preview.kind)) return

    const { point, x, y } = toPoint(event)

    const isClick = !isDrag({ x: preview.startX, y: preview.startY }, { x, y })
    if (isClick) {
      // Click-to-start stays armed: the pointer can move without a button and
      // the next click finishes the shape.
      awaitingSecondClickRef.current = true
      return
    }

    setPreview(null)
    awaitingSecondClickRef.current = false
    commit([...drawings, newDrawing(preview.kind, [...preview.anchors, point])])
    onToolDone()
  }

  /**
   * A cancel is the browser abandoning the gesture, not the user finishing it:
   * an incoming call, the app switcher, an iOS edge swipe. Keep what the
   * preview already shows instead of silently dropping visible work. A tap
   * that never moved is still discarded, and a three-click channel keeps its
   * collected anchors so the next click can finish it.
   */
  function handlePointerCancel(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.pointerId !== activePointerRef.current) return
    activePointerRef.current = null
    const drag = dragRef.current
    if (drag && dragPreview && !sameDrawing(dragPreview, drag.original)) {
      commit(drawings.map((drawing) => (drawing.id === dragPreview.id ? dragPreview : drawing)))
      clearInteraction()
      return
    }

    if (preview) {
      // A preview waiting for its second click has no gesture to cancel.
      if (awaitingSecondClickRef.current) return
      const action = cancelAction(
        THREE_CLICK_TOOLS.has(preview.kind),
        { x: preview.startX, y: preview.startY },
        { x: preview.currentX, y: preview.currentY },
      )
      if (action === 'keep') return
      if (action === 'commit') {
        commit([...drawings, newDrawing(preview.kind, [...preview.anchors, preview.current])])
        clearInteraction()
        onToolDone()
        return
      }
    }

    clearInteraction()
  }

  function newDrawing(kind: DrawTool, points: DrawingPoint[]): Drawing {
    // A disjoint channel is placed with three clicks; its second line starts
    // at the third anchor and keeps the first line's bar span until the end
    // handle is dragged.
    let anchors = points
    if (kind === 'disjoint-channel' && points.length === 3) {
      const end = disjointChannelEnd(points)
      if (end) anchors = [...points, end]
    }
    return createDrawing(kind, anchors, { id: crypto.randomUUID(), color: DRAWING_COLOR })
  }

  function resolveDrag(drag: Drag, raw: DrawingPoint): Drawing {
    const deltaIndex = raw.index - drag.startRaw.index
    const deltaPrice = raw.price - drag.startRaw.price

    // A regression trend is defined only by its bar range. Vertical movement
    // must not create a no-op edit or hint that the fitted line is being moved.
    if (drag.original.kind === 'regression-trend') {
      if (deltaIndex === 0) return drag.original
      if (drag.mode.kind === 'anchor') {
        const anchor = drag.original.points[drag.mode.anchor]
        if (!anchor) return drag.original
        return moveAnchor(drag.original, drag.mode.anchor, {
          index: anchor.index + deltaIndex,
          price: anchor.price,
        })
      }
      return translateDrawing(drag.original, deltaIndex, 0)
    }

    // A disjoint channel's last handle only sets where the second line ends.
    // The line stays parallel to the first, so vertical movement is a no-op.
    if (
      drag.original.kind === 'disjoint-channel' &&
      drag.mode.kind === 'anchor' &&
      drag.mode.anchor === 3
    ) {
      if (deltaIndex === 0) return drag.original
      const end = drag.original.points[3]
      if (!end) return drag.original
      return moveAnchor(drag.original, 3, { index: end.index + deltaIndex, price: end.price })
    }

    // A flat top/bottom's level handle only sets the flat price. The line spans
    // the trend anchors' time range, so horizontal movement is a no-op edit.
    if (
      drag.original.kind === 'flat-top-bottom' &&
      drag.mode.kind === 'anchor' &&
      drag.mode.anchor === 2
    ) {
      if (deltaPrice === 0) return drag.original
      const [start, end, level] = drag.original.points
      if (!start || !end || !level) return drag.original
      const index = (start.index + end.index) / 2
      const price = applyMagnet(level.price + deltaPrice, candles[Math.round(index)])
      return moveAnchor(drag.original, 2, { index: level.index, price })
    }

    if (drag.mode.kind === 'anchor') {
      const anchor = drag.original.points[drag.mode.anchor]
      if (!anchor) return drag.original
      // A click without movement must not re-snap an off-magnet anchor.
      if (deltaIndex === 0 && deltaPrice === 0) return drag.original

      // Deltas come from the unsnapped pointer, so the anchor cannot jump just
      // because its own start snapped to a different OHLC level than the target.
      const index = anchor.index + deltaIndex
      const candle = candles[Math.round(index)]
      const price = applyMagnet(anchor.price + deltaPrice, candle)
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
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={(event) => {
          if (activePointerRef.current !== event.pointerId) return
          // Capture can vanish before a release (an OS gesture, a browser
          // hand-off). Drop the whole gesture rather than leaving the eraser
          // armed or a drag preview attached to a pointer that is gone.
          clearInteraction()
        }}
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
  } else if (drawing.kind === 'crossline') {
    ctx.beginPath()
    ctx.moveTo(context.plot.x, a.y)
    ctx.lineTo(context.plot.x + context.plot.width, a.y)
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
      case 'extended': {
        const [from, to] = lineSpan(a, b, context.plot)
        ctx.beginPath()
        ctx.moveTo(from.x, from.y)
        ctx.lineTo(to.x, to.y)
        ctx.stroke()
        break
      }
      case 'angle': {
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()

        ctx.save()
        ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace'
        ctx.textAlign = 'left'
        ctx.textBaseline = 'bottom'
        const label = `${angleBetween(a, b).toFixed(1)}°`
        const labelWidth = ctx.measureText(label).width
        // Skip the readout when the pane is too narrow to show it whole; a
        // clipped angle is noise, the segment still tells the story.
        if (labelWidth + 6 <= context.plot.width - 4) {
          const right = Math.max(
            context.plot.x + 2,
            context.plot.x + context.plot.width - labelWidth - 6,
          )
          const x = Math.min(Math.max(b.x + 8, context.plot.x + 2), right)
          const y = Math.min(
            Math.max(b.y - 4, context.plot.y + 12),
            context.plot.y + context.plot.height - 2,
          )
          ctx.fillText(label, x, y)
        }
        ctx.restore()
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
      case 'parallel-channel': {
        const offset = drawing.points[2]
        if (!offset) {
          // Before the third click the preview has only the base; stroke it so
          // the first click already gives placement feedback.
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
          break
        }
        const c = drawingToScreen(offset, context)
        const [offsetStart, offsetEnd] = parallelChannelLine(a, b, c)

        ctx.save()
        ctx.globalAlpha = 0.1
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.lineTo(offsetEnd.x, offsetEnd.y)
        ctx.lineTo(offsetStart.x, offsetStart.y)
        ctx.closePath()
        ctx.fill()
        ctx.restore()

        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.moveTo(offsetStart.x, offsetStart.y)
        ctx.lineTo(offsetEnd.x, offsetEnd.y)
        ctx.stroke()
        break
      }
      case 'flat-top-bottom': {
        const channel = flatTopBottomScreens(drawing, context)
        if (!channel) {
          // Two clicks so far: only the sloped line exists yet.
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
          break
        }

        ctx.save()
        ctx.globalAlpha = 0.1
        ctx.beginPath()
        ctx.moveTo(channel.base[0].x, channel.base[0].y)
        ctx.lineTo(channel.base[1].x, channel.base[1].y)
        ctx.lineTo(channel.flat[1].x, channel.flat[1].y)
        ctx.lineTo(channel.flat[0].x, channel.flat[0].y)
        ctx.closePath()
        ctx.fill()
        ctx.restore()

        ctx.beginPath()
        ctx.moveTo(channel.base[0].x, channel.base[0].y)
        ctx.lineTo(channel.base[1].x, channel.base[1].y)
        ctx.moveTo(channel.flat[0].x, channel.flat[0].y)
        ctx.lineTo(channel.flat[1].x, channel.flat[1].y)
        ctx.stroke()
        break
      }
      case 'disjoint-channel': {
        const channel = disjointChannelScreens(drawing, context)
        if (!channel) {
          // Two clicks so far: only the first line exists yet.
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
          break
        }

        const band = disjointChannelBand(channel)
        if (band) {
          ctx.save()
          ctx.globalAlpha = 0.1
          ctx.beginPath()
          ctx.moveTo(band[0].x, band[0].y)
          ctx.lineTo(band[1].x, band[1].y)
          ctx.lineTo(band[2].x, band[2].y)
          ctx.lineTo(band[3].x, band[3].y)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
        }

        // The lines can start and end at different times, so they never get
        // the connector strokes a parallel channel would have.
        ctx.beginPath()
        ctx.moveTo(channel.base[0].x, channel.base[0].y)
        ctx.lineTo(channel.base[1].x, channel.base[1].y)
        ctx.moveTo(channel.parallel[0].x, channel.parallel[0].y)
        ctx.lineTo(channel.parallel[1].x, channel.parallel[1].y)
        ctx.stroke()
        break
      }
      case 'pitchfork':
      case 'schiff-pitchfork': {
        const fork = pitchforkScreens(drawing, context)
        if (!fork) {
          // Two clicks so far: the median has no midpoint to aim at yet, so
          // the line between the anchors is the placement guide. A committed
          // fork with no direction still keeps the base the user placed.
          ctx.beginPath()
          if (drawing.points[2]) {
            const c = drawingToScreen(drawing.points[2], context)
            ctx.moveTo(b.x, b.y)
            ctx.lineTo(c.x, c.y)
          } else {
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
          }
          ctx.stroke()
          break
        }

        ctx.beginPath()
        for (const [from, to] of [fork.median, ...fork.tines, fork.base]) {
          ctx.moveTo(from.x, from.y)
          ctx.lineTo(to.x, to.y)
        }
        ctx.stroke()
        break
      }
      case 'regression-trend': {
        const channel = regressionChannelScreens(drawing, context)
        if (!channel) {
          // Fewer than two loaded bars: keep the selected span visible so the
          // shape can still be selected and its anchors dragged.
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
          break
        }

        ctx.save()
        ctx.globalAlpha = 0.08
        ctx.beginPath()
        ctx.moveTo(channel.upper[0].x, channel.upper[0].y)
        ctx.lineTo(channel.upper[1].x, channel.upper[1].y)
        ctx.lineTo(channel.lower[1].x, channel.lower[1].y)
        ctx.lineTo(channel.lower[0].x, channel.lower[0].y)
        ctx.closePath()
        ctx.fill()
        ctx.restore()

        for (const [from, to] of [channel.base, channel.upper, channel.lower]) {
          ctx.beginPath()
          ctx.moveTo(from.x, from.y)
          ctx.lineTo(to.x, to.y)
          ctx.stroke()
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
  for (const screen of drawingAnchors(drawing, context)) {
    ctx.beginPath()
    ctx.arc(screen.x, screen.y, radius, 0, Math.PI * 2)
    ctx.fill()
  }
}

/**
 * The ruler overlay: a dashed span, two handles and a label with the move in
 * price, percent and bars. Drawn last so it sits above the drawings.
 */
function drawMeasure(
  ctx: CanvasRenderingContext2D,
  measure: Measure,
  context: DrawingContext,
  touch: boolean,
): void {
  const a = drawingToScreen(measure.start, context)
  const b = drawingToScreen(measure.current, context)
  const result = measureBetween(measure.start, measure.current)
  const colour = result.deltaPrice >= 0 ? '#2ebd85' : '#f6465d'

  ctx.save()
  ctx.strokeStyle = colour
  ctx.fillStyle = colour
  ctx.lineWidth = 1.5
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.moveTo(a.x, a.y)
  ctx.lineTo(b.x, b.y)
  ctx.stroke()
  ctx.setLineDash([])

  const radius = touch ? TOUCH_SELECTED_ANCHOR_RADIUS : SELECTED_ANCHOR_RADIUS
  for (const point of [a, b]) {
    ctx.beginPath()
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
    ctx.fill()
  }

  // Pick the longest label that fits the pane; multi-pane grids can be much
  // narrower than a full chart. If even the price alone does not fit, trim it
  // character by character so both edges stay inside the plot clip.
  const maxWidth = context.plot.width - 4
  if (maxWidth < 24) {
    ctx.restore()
    return
  }

  ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace'
  const candidates = [
    `${formatSignedAdaptive(result.deltaPrice)} (${formatPercent(result.percent)}) · ${result.bars} bars`,
    `${formatSignedAdaptive(result.deltaPrice)} (${formatPercent(result.percent)})`,
    formatSignedAdaptive(result.deltaPrice),
  ]
  let text = candidates[candidates.length - 1] ?? ''
  for (const candidate of candidates) {
    if (ctx.measureText(candidate).width + 14 <= maxWidth) {
      text = candidate
      break
    }
  }
  if (ctx.measureText(text).width + 14 > maxWidth) {
    while (text.length > 1 && ctx.measureText(`${text}…`).width + 14 > maxWidth) {
      text = text.slice(0, -1)
    }
    text = `${text}…`
  }

  const width = Math.min(ctx.measureText(text).width + 14, maxWidth)
  const height = 22
  const x = Math.min(
    Math.max((a.x + b.x) / 2 - width / 2, context.plot.x + 2),
    context.plot.x + context.plot.width - width - 2,
  )
  const y = Math.min(
    Math.max((a.y + b.y) / 2 - height - 8, context.plot.y + 2),
    context.plot.y + context.plot.height - height - 2,
  )

  ctx.fillStyle = 'rgb(15 20 26 / 92%)'
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = colour
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1)
  ctx.fillStyle = colour
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x + width / 2, y + height / 2 + 0.5)
  ctx.restore()
}
