import { randomId } from '../lib/id'
import type { DrawingStore } from '../data/drawingStore'
import { newStyledDrawing } from '../data/templateStore'
import { formatAdaptive, formatPrice } from '../lib/format'
import { heikinAshi, type ChartType } from './chartTypes'
import { onImageReady } from './drawing/images'
import { barInterval, distance, indexToTime, timeToIndex } from './drawing/geometry'
import { isDrawingKind, newDrawing, TOOLS } from './drawing/registry'
import { handlesFor, hitShapes, paintShapes, shapesFor, toolEnv, xSpan } from './drawing/render'
import type { Anchor, Drawing, DrawingKind, Point, ToolEnv } from './drawing/types'
import { plotRect, studyLayout } from './layout'
import { themeStore } from '../data/theme'
import { darkTheme, lightTheme, renderChart, type ChartTheme, type OverlaySeries } from './render'
import { clamp, niceTicks, priceExtent, yToPrice, type PlotRect, type PriceExtent } from './scales'
import { paneStudies, type StudyPane } from './studies'
import { formatCrosshairTime, timeTicks } from './timeAxis'
import type { Candle } from './types'
import { clampView, DEFAULT_VIEW, panView, viewWindow, zoomView, type View } from './viewport'

export type Tool = 'cursor' | 'measure' | 'eraser' | DrawingKind
export type MagnetMode = 'off' | 'weak' | 'strong'

export interface ChartData {
  symbol: string
  candles: readonly Candle[]
  overlays: readonly OverlaySeries[]
  studies: readonly StudyPane[]
  countdown: string | undefined
  chartType: ChartType
  tool: Tool
  magnet: MagnetMode
  hidden: boolean
  locked: boolean
}

export interface ChartEvents {
  onHover: (index: number | null) => void
  onSelect: (drawing: Drawing | null) => void
  onToolDone: () => void
  /** The user moved or zoomed the chart themselves. */
  onUserView: () => void
  onModes: (modes: ScaleModes) => void
  /** The window reached the oldest loaded bar. */
  onNeedHistory: () => void
}

/** Where another chart's pointer is; `price` is null outside its price pane. */
export interface Crosshair {
  symbol: string
  time: number
  price: number | null
}

/** The stretch of time a chart shows. */
export interface TimeRange {
  from: number
  to: number
}

export interface PickedBar {
  index: number
  time: number
  /** From the chart's left edge. */
  x: number
}

export interface ScaleModes {
  auto: boolean
  log: boolean
}

/** A drawing being placed: the anchors so far plus the one following the pointer. */
interface Draft {
  kind: DrawingKind
  anchors: Anchor[]
  pointer: Anchor
  pressedAt: Point
}

type Gesture =
  | { type: 'pan'; last: Point; time: number; velocity: number }
  | { type: 'price-axis'; startY: number; extent: PriceExtent }
  | { type: 'time-axis'; startX: number; view: View }
  | { type: 'move'; original: Drawing; start: Point; current: Drawing; moved: boolean }
  | { type: 'handle'; original: Drawing; index: number; current: Drawing; moved: boolean }
  | { type: 'freehand' }
  | { type: 'erase' }
  | { type: 'pinch'; distance: number; view: View; ratio: number }

const CLICK_SLOP = 5
const FRICTION = 0.92
const FONT = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
const MEASURE_UP = '#2962ff'
const SELECTION = '#2962ff'

const REVEAL_MS = 650
const REVEAL_STAGGER_MS = 140

/**
 * Owns one chart's canvases and every input on them. The view lives here, not
 * in React, so panning and hovering repaint at display rate without rendering
 * a component tree.
 */
export class ChartController {
  private data: ChartData = {
    symbol: '',
    candles: [],
    overlays: [],
    studies: [],
    countdown: undefined,
    chartType: 'candles',
    tool: 'cursor',
    magnet: 'off',
    hidden: false,
    locked: false,
  }
  private view: View = DEFAULT_VIEW
  private manual: PriceExtent | null = null
  private log = false
  private width = 0
  private height = 0
  private pointer: (Point & { touch: boolean }) | null = null
  private pointers = new Map<number, Point>()
  private gesture: Gesture | null = null
  private draft: Draft | null = null
  private measure: { start: Anchor; end: Anchor; done: boolean; pressed: Point } | null = null
  private selected: string | null = null
  private hovered: string | null = null
  private hoverIndex: number | null = null
  private clipboard: Drawing | null = null
  /** Drawings animating in, by id; `null` until their first frame. */
  private reveals = new Map<string, { delay: number; start: number | null }>()
  private smoothCache: { source: readonly Candle[]; result: Candle[] } | null = null
  private frame = 0
  private paintedExtent: PriceExtent | null = null
  private readonly painted = new Set<() => void>()
  private readonly crosshairListeners = new Set<(at: Crosshair | null) => void>()
  private readonly rangeListeners = new Set<(range: TimeRange) => void>()
  private sendingCrosshair = false
  private remote: Crosshair | null = null
  private remoteFrom: object | null = null
  /** Another chart's range that needs history this one has not loaded yet. */
  private following: { range: TimeRange; keepZoom: boolean } | null = null
  private baseDirty = true
  private momentum = 0
  private readonly cleanup: (() => void)[] = []

  private readonly host: HTMLElement
  private readonly base: HTMLCanvasElement
  private readonly top: HTMLCanvasElement
  private readonly store: DrawingStore
  private readonly events: ChartEvents

  constructor(host: HTMLElement, base: HTMLCanvasElement, top: HTMLCanvasElement, store: DrawingStore, events: ChartEvents) {
    this.host = host
    this.base = base
    this.top = top
    this.store = store
    this.events = events

    this.listen(host, 'pointerdown', this.onPointerDown)
    this.listen(host, 'pointermove', this.onPointerMove)
    this.listen(host, 'pointerup', this.onPointerUp)
    this.listen(host, 'pointercancel', this.onPointerCancel)
    this.listen(host, 'pointerleave', this.onPointerLeave)
    this.listen(host, 'dblclick', this.onDoubleClick)
    this.listen(host, 'contextmenu', this.onContextMenu)
    this.listen(host, 'wheel', this.onWheel)
    this.cleanup.push(store.subscribe(() => this.onStore()))
    this.cleanup.push(onImageReady(() => this.invalidate()))
    this.cleanup.push(themeStore.subscribe(() => this.invalidate()))

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      this.width = entry.contentRect.width
      this.height = entry.contentRect.height
      this.invalidate()
    })
    observer.observe(host)
    this.cleanup.push(() => observer.disconnect())
  }

  destroy(): void {
    for (const dispose of this.cleanup) dispose()
    cancelAnimationFrame(this.frame)
    cancelAnimationFrame(this.momentum)
  }

  update(data: ChartData): void {
    const previous = this.data
    this.data = data
    const last = previous.candles.at(-1)
    // While scrolled back, new live bars must not drag the window along.
    if (last && this.view.offset < 0 && data.candles.length > previous.candles.length) {
      let added = 0
      while ((data.candles.at(-1 - added)?.time ?? 0) > last.time) added += 1
      this.view = { ...this.view, offset: this.view.offset - added }
    }
    if (previous.tool !== data.tool) {
      this.draft = null
      // A finished measurement outlives the switch back to the cursor.
      if (!(data.tool === 'cursor' && this.measure?.done)) this.measure = null
      if (data.tool !== 'cursor') this.select(null)
    }
    if (data.candles.length > 0 && data.candles.length !== previous.candles.length) {
      this.view = clampView(this.view, data.candles.length)
    }
    if (data.hidden || data.locked) {
      this.draft = null
      this.select(null)
    }
    if (previous.symbol !== data.symbol || previous.candles[0]?.time !== data.candles[0]?.time) {
      this.applyFollowing()
      this.reportHover()
    }
    this.host.style.cursor = data.tool === 'cursor' ? 'crosshair' : data.tool === 'eraser' ? 'cell' : 'crosshair'
    this.invalidate()
  }

  // ——— commands ———

  zoomBy(factor: number): void {
    this.setView(zoomView(this.view, factor, 1, this.data.candles.length))
  }

  scrollBy(bars: number): void {
    this.setView(panView(this.view, bars, this.data.candles.length))
  }

  /**
   * Shows the bars from `from` to the newest of a series of `total`. The series
   * is passed in because freshly loaded history may not have arrived here yet.
   */
  showFrom(from: number, total: number): void {
    this.following = null
    const count = total - from
    this.manual = null
    this.view = clampView({ bars: count * 1.04, offset: count * 0.04 }, total)
    this.modesChanged()
    this.invalidate()
  }

  get currentView(): View {
    return this.view
  }

  restoreView(view: View): void {
    this.following = null
    this.view = view
    this.manual = null
    this.modesChanged()
    this.invalidate()
  }

  reset(): void {
    this.manual = null
    this.modesChanged()
    this.setView(DEFAULT_VIEW)
  }

  toggleLog(): void {
    this.log = !this.log
    this.manual = null
    this.modesChanged()
    this.invalidate()
  }

  autoScale(): void {
    this.manual = null
    this.modesChanged()
    this.invalidate()
  }

  get modes(): ScaleModes {
    return { auto: this.manual === null, log: this.log }
  }

  /** Wipes in drawings, one after another, as they appear. */
  reveal(symbol: string, ids: readonly string[]): void {
    if (symbol !== this.data.symbol) return
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    ids.forEach((id, i) => this.reveals.set(id, { delay: i * REVEAL_STAGGER_MS, start: null }))
  }

  get drawings(): Drawing[] {
    return this.store.get(this.data.symbol)
  }

  get selection(): Drawing | null {
    return this.drawings.find((drawing) => drawing.id === this.selected) ?? null
  }

  select(id: string | null): void {
    if (this.selected === id) return
    this.selected = id
    this.events.onSelect(this.selection)
    this.invalidate(false)
  }

  /** `amend` folds the change into the previous undo step, for typing. */
  patchSelected(patch: Partial<Pick<Drawing, 'color' | 'width' | 'style' | 'text' | 'locked' | 'levels'>>, amend = false): void {
    const next = this.drawings.map((d) => (d.id === this.selected ? { ...d, ...patch } : d))
    if (amend) this.store.amend(this.data.symbol, next)
    else this.replace(next)
  }

  /** A picture can finish loading after the selection has moved on. */
  setPicture(symbol: string, id: string, src: string): void {
    if (this.data.locked) return
    const current = this.store.get(symbol)
    // Gone or locked meanwhile: committing anyway would throw away redo.
    if (!current.some((d) => d.id === id && !d.locked)) return
    this.store.commit(symbol, current.map((d) => (d.id === id ? { ...d, src } : d)))
  }

  /** The symbol on screen, for work that finishes after it may have changed. */
  get symbol(): string {
    return this.data.symbol
  }

  removeSelected(): void {
    const target = this.selection
    if (!target || target.locked) return
    this.replace(this.drawings.filter((d) => d !== target))
    this.select(null)
  }

  cloneSelected(source: Drawing | null = this.selection): void {
    if (!source || this.data.locked) return
    const step = barInterval(this.data.candles) * Math.max(2, Math.round(this.view.bars * 0.03))
    const copy: Drawing = {
      ...source,
      id: randomId(),
      locked: false,
      // A copy is the user's, so clearing the assistant's drawings keeps it.
      agent: false,
      points: source.points.map((p) => ({ time: p.time + step, price: p.price })),
    }
    this.replace([...this.drawings, copy])
    this.select(copy.id)
  }

  /** Returns true when the key was used. */
  handleKey(event: KeyboardEvent): boolean {
    const modifier = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    const { symbol } = this.data

    if (modifier && key === 'z' && !event.shiftKey) this.store.undo(symbol)
    else if (modifier && (key === 'y' || (key === 'z' && event.shiftKey))) this.store.redo(symbol)
    else if (modifier && key === 'c' && this.selection) this.clipboard = this.selection
    else if (modifier && key === 'v' && this.clipboard) this.cloneSelected(this.clipboard)
    else if (modifier) return false
    else if (event.altKey && key === 'r') this.reset()
    else if (event.altKey) return false
    else if (key === 'delete' || key === 'backspace') this.removeSelected()
    else if (key === 'escape') this.cancel()
    else if (key === 'enter' && this.draft) this.finishOpenEnded()
    else if (key === 'arrowleft') this.scrollBy(-(event.shiftKey ? 20 : 3))
    else if (key === 'arrowright') this.scrollBy(event.shiftKey ? 20 : 3)
    else if (key === '+' || key === '=') this.zoomBy(0.85)
    else if (key === '-') this.zoomBy(1 / 0.85)
    else return false
    return true
  }

  /** Called after each repaint, for what is laid over the canvas. */
  onPaint(listener: () => void): () => void {
    this.painted.add(listener)
    return () => this.painted.delete(listener)
  }

  /** Called as the user's pointer moves over this chart, with null when it leaves. */
  onCrosshair(listener: (at: Crosshair | null) => void): () => void {
    this.crosshairListeners.add(listener)
    return () => this.crosshairListeners.delete(listener)
  }

  /** Called when this chart is scrolled or zoomed, but not when it follows another. */
  onViewRange(listener: (range: TimeRange) => void): () => void {
    this.rangeListeners.add(listener)
    return () => this.rangeListeners.delete(listener)
  }

  /** `from` names the chart it belongs to, so only that one's leaving removes it. */
  showCrosshair(at: Crosshair | null, from: object | null = null): void {
    if (at === null && this.remote === null) return
    this.remote = at
    this.remoteFrom = from
    this.invalidate(false)
  }

  dropCrosshair(from: object): void {
    if (this.remoteFrom === from) this.showCrosshair(null)
  }

  stopFollowing(): void {
    this.following = null
  }

  /** Scrolls to another chart's range; `keepZoom` only lines up the right edge. */
  followRange(range: TimeRange, keepZoom: boolean): void {
    cancelAnimationFrame(this.momentum)
    this.following = { range, keepZoom }
    this.events.onUserView()
    this.applyFollowing()
    this.invalidate()
  }

  /** Kept until the history it needs has arrived, so a clamped view is retried. */
  private applyFollowing(): void {
    const { candles } = this.data
    if (!this.following || candles.length === 0) return
    const { range, keepZoom } = this.following
    const right = timeToIndex(range.to, candles)
    const left = timeToIndex(range.from, candles)
    const bars = keepZoom ? this.view.bars : right - left
    this.view = clampView({ bars, offset: right - candles.length }, candles.length)
    if ((keepZoom ? right - bars : left) >= 0) this.following = null
    if (viewWindow(this.view, candles.length).from < 30) this.events.onNeedHistory()
  }

  /** The loaded bar nearest a pointer's page position, and where it is drawn. */
  barAt(clientX: number): PickedBar | null {
    if (this.data.candles.length === 0) return null
    return this.barByIndex(Math.round(this.env().index(this.local({ clientX, clientY: 0 }).x)))
  }

  /** The bar `by` bars on from the one at `time`; times survive older history arriving. */
  barFrom(time: number, by: number): PickedBar | null {
    const { candles } = this.data
    if (candles.length === 0) return null
    return this.barByIndex(Math.round(timeToIndex(time, candles)) + by)
  }

  private barByIndex(at: number): PickedBar {
    const { candles } = this.data
    const index = clamp(at, 0, candles.length - 1)
    return { index, time: candles[index]?.time ?? 0, x: this.env().x(index) }
  }

  /** The drawings on screen that can be pointed at. */
  visibleDrawings(): readonly Drawing[] {
    return this.data.hidden ? [] : this.drawings
  }

  drawingUnder(clientX: number, clientY: number): Drawing | null {
    return this.drawingAt(this.local({ clientX, clientY }), 10)
  }

  /** Where a time falls on screen, or null when it is before the loaded bars. */
  timeToPixel(time: number): number | null {
    const { candles } = this.data
    const first = candles[0]
    if (!first || time < first.time) return null
    // The painted scale: a test marks thousands of trades each repaint.
    return this.env(this.paintedExtent ?? this.extent()).x(timeToIndex(time, candles))
  }

  /** Where prices are drawn, for marks laid over the chart to stay inside. */
  priceArea(): PlotRect {
    return this.main
  }

  /** Height of a price on screen, or null when it is outside the price pane. */
  priceToPixel(price: number): number | null {
    if (this.data.candles.length === 0 || this.height < 2) return null
    // The scale as last painted: fitting it again scans every visible value.
    const y = this.env(this.paintedExtent ?? this.extent()).y(price)
    const { main } = this
    return y >= main.y && y <= main.y + main.height ? y : null
  }

  /** The price under a pointer's page position, kept within the price pane. */
  pixelToPrice(clientY: number): number | null {
    if (this.data.candles.length === 0) return null
    const { main } = this
    // Inset by a pixel, so a line dragged to the edge stays on screen.
    const y = clamp(this.local({ clientX: 0, clientY }).y, main.y + 1, main.y + main.height - 1)
    return this.env().price(y)
  }

  /** The chart as currently shown, for a screenshot. */
  snapshot(): HTMLCanvasElement {
    // A change may still be waiting for its frame (a theme switch, say).
    if (this.frame) {
      cancelAnimationFrame(this.frame)
      this.frame = 0
      this.paint()
    }
    const canvas = document.createElement('canvas')
    canvas.width = this.base.width
    canvas.height = this.base.height
    const ctx = canvas.getContext('2d')
    if (ctx) {
      // A saved picture needs the backdrop the screen gets from the page.
      ctx.fillStyle = this.palette.background
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx?.drawImage(this.base, 0, 0)
    ctx?.drawImage(this.top, 0, 0)
    return canvas
  }

  // ——— geometry ———

  private get palette(): ChartTheme {
    return themeStore.get() === 'light' ? lightTheme : darkTheme
  }

  private get plot(): PlotRect {
    return plotRect(this.width, this.height)
  }

  private get main(): PlotRect {
    return studyLayout(this.plot, paneStudies(this.data.studies).length).main
  }

  private extent(): PriceExtent {
    if (this.manual) return { ...this.manual, log: this.log }
    const { candles, overlays, chartType } = this.data
    // Fit what is painted: smoothed bars can reach beyond the raw ones.
    const series = chartType === 'heikin-ashi' ? this.smoothed(candles) : candles
    const { from, to } = viewWindow(this.view, candles.length)
    const visible = series.slice(Math.max(0, Math.floor(from)), Math.max(0, Math.ceil(to)))
    const auto = priceExtent(visible.length > 0 ? visible : series.slice(-1))
    for (const overlay of overlays) {
      for (let i = Math.max(0, Math.floor(from)); i < Math.min(to, overlay.values.length); i += 1) {
        const value = overlay.values[i]
        if (value === null || value === undefined) continue
        auto.min = Math.min(auto.min, value)
        auto.max = Math.max(auto.max, value)
      }
    }
    return { ...auto, log: this.log }
  }

  private env(extent = this.extent()): ToolEnv {
    const { candles } = this.data
    return toolEnv({
      plot: this.main,
      extent,
      candles,
      ...viewWindow(this.view, candles.length),
      formatPrice: formatAdaptive,
    })
  }

  private local(event: { clientX: number; clientY: number }): Point {
    const bounds = this.host.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  private region(point: Point): 'plot' | 'price-axis' | 'time-axis' {
    const { x, y, width, height } = this.plot
    if (point.x > x + width) return 'price-axis'
    return point.y > y + height ? 'time-axis' : 'plot'
  }

  /** The anchor under a pixel: snapped to a bar, and to OHLC with the magnet. */
  private anchorAt(point: Point, event: { ctrlKey: boolean; metaKey: boolean }, free = false): Anchor {
    const env = this.env()
    const index = free ? env.index(point.x) : Math.round(env.index(point.x))
    let price = env.price(point.y)
    // Holding Ctrl/Cmd flips the magnet for one placement.
    const magnet = event.ctrlKey || event.metaKey ? (this.data.magnet === 'off' ? 'strong' : 'off') : this.data.magnet
    const candle = this.data.candles[Math.round(index)]
    if (!free && magnet !== 'off' && candle) {
      const nearest = [candle.open, candle.high, candle.low, candle.close].reduce((a, b) =>
        Math.abs(b - price) < Math.abs(a - price) ? b : a,
      )
      if (magnet === 'strong' || Math.abs(env.y(nearest) - point.y) <= 14) price = nearest
    }
    return { time: indexToTime(index, this.data.candles), price }
  }

  /** Shift constrains a segment to 45° steps on screen. */
  private constrain(point: Point, from: Anchor | undefined, shift: boolean): Point {
    if (!shift || !from) return point
    const env = this.env()
    const start = { x: env.x(timeToIndex(from.time, this.data.candles)), y: env.y(from.price) }
    const angle = Math.round(Math.atan2(point.y - start.y, point.x - start.x) / (Math.PI / 4)) * (Math.PI / 4)
    const length = distance(start, point)
    return { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length }
  }

  private drawingAt(point: Point, slop: number): Drawing | null {
    if (this.data.hidden) return null
    const ctx = this.top.getContext('2d')
    if (!ctx || this.region(point) !== 'plot') return null
    const env = this.env()
    const list = this.drawings
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const drawing = list[i]
      if (drawing && hitShapes(ctx, shapesFor(drawing, env), point, env.plot, slop)) return drawing
    }
    return null
  }

  private handleAt(point: Point, slop: number): number {
    const drawing = this.selection
    if (!drawing || drawing.locked || TOOLS[drawing.kind].points === 'free') return -1
    return handlesFor(drawing, this.env()).findIndex((handle) => distance(handle, point) <= slop + 3)
  }

  // ——— placement ———

  private place(draft: Draft, anchors: Anchor[]): void {
    const tool = TOOLS[draft.kind]
    let points = anchors
    if (tool.complete) {
      const env = this.env()
      const handles = anchors.map((a) => {
        const index = timeToIndex(a.time, this.data.candles)
        return { index, price: a.price, x: env.x(index), y: env.y(a.price) }
      })
      points = tool.complete(handles, env).map((p) => ({ time: indexToTime(p.index, this.data.candles), price: p.price }))
    }
    const drawing = newStyledDrawing(draft.kind, points, randomId())
    this.draft = null
    this.replace([...this.drawings, drawing])
    this.select(drawing.id)
    this.events.onToolDone()
  }

  /** Ends a tool that takes any number of clicks. */
  private finishOpenEnded(): void {
    const draft = this.draft
    if (!draft || TOOLS[draft.kind].points !== 'multi') return
    if (draft.anchors.length >= 2) this.place(draft, draft.anchors)
    else this.cancel()
  }

  /** Measuring is a one-off: the tool is put away once the second point is set. */
  private finishMeasure(): void {
    if (this.measure?.done && this.data.tool === 'measure') this.events.onToolDone()
  }

  private cancel(): void {
    this.gesture = null
    this.draft = null
    this.measure = null
    this.select(null)
    this.invalidate(false)
  }

  private replace(next: Drawing[]): void {
    this.store.commit(this.data.symbol, next)
  }

  private onStore(): void {
    if (this.selected) {
      if (!this.selection) this.selected = null
      this.events.onSelect(this.selection)
    }
    this.invalidate(false)
  }

  // ——— input ———

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.data.candles.length === 0) return
    cancelAnimationFrame(this.momentum)
    const point = this.local(event)
    this.pointer = { ...point, touch: event.pointerType === 'touch' }
    this.pointers.set(event.pointerId, point)
    this.host.setPointerCapture(event.pointerId)

    const [first, second] = [...this.pointers.values()]
    if (first && second) {
      this.draft = null
      const ratio = ((first.x + second.x) / 2 - this.plot.x) / this.plot.width
      this.gesture = { type: 'pinch', distance: distance(first, second), view: this.view, ratio }
      return
    }

    if (this.measure?.done) {
      this.measure = null
      this.invalidate(false)
    }
    const region = this.region(point)
    if (region === 'price-axis') {
      this.gesture = { type: 'price-axis', startY: point.y, extent: this.extent() }
      return
    }
    if (region === 'time-axis') {
      this.gesture = { type: 'time-axis', startX: point.x, view: this.view }
      return
    }

    const { tool, locked, hidden } = this.data
    if (tool === 'eraser') {
      this.gesture = { type: 'erase' }
      this.erase(point)
      return
    }
    if (tool === 'measure' || (tool === 'cursor' && (event.shiftKey || (this.measure && !this.measure.done)))) {
      const anchor = this.anchorAt(point, event)
      this.measure =
        this.measure && !this.measure.done
          ? { ...this.measure, end: anchor, done: true }
          : { start: anchor, end: anchor, done: false, pressed: point }
      this.finishMeasure()
      this.invalidate(false)
      return
    }
    this.measure = null

    if (isDrawingKind(tool) && !locked && !hidden) {
      this.pressTool(tool, point, event)
      return
    }

    const slop = event.pointerType === 'touch' ? 16 : 6
    if (!locked && !hidden) {
      const handle = this.handleAt(point, slop)
      const selection = this.selection
      if (handle >= 0 && selection) {
        this.gesture = { type: 'handle', original: selection, index: handle, current: selection, moved: false }
        return
      }
      const hit = this.drawingAt(point, slop)
      if (hit) {
        this.select(hit.id)
        if (!hit.locked) this.gesture = { type: 'move', original: hit, start: point, current: hit, moved: false }
        return
      }
    }
    this.select(null)
    this.gesture = { type: 'pan', last: point, time: event.timeStamp, velocity: 0 }
  }

  private pressTool(kind: DrawingKind, point: Point, event: PointerEvent): void {
    const tool = TOOLS[kind]
    const draft = this.draft
    const free = tool.points === 'free'
    const anchor = this.anchorAt(this.constrain(point, draft?.anchors.at(-1), event.shiftKey), event, free)

    if (!draft) {
      const next: Draft = { kind, anchors: [anchor], pointer: anchor, pressedAt: point }
      if (tool.points === 1) this.place(next, next.anchors)
      else {
        this.draft = next
        if (free) this.gesture = { type: 'freehand' }
        this.invalidate(false)
      }
      return
    }

    const anchors = [...draft.anchors, anchor]
    if (tool.points === 'multi') {
      // The second press of a double-click lands on the last anchor: finish.
      if (distance(point, draft.pressedAt) <= CLICK_SLOP) this.finishOpenEnded()
      else this.draft = { ...draft, anchors, pointer: anchor, pressedAt: point }
    } else if (anchors.length >= (tool.points as number)) {
      this.place(draft, anchors)
    } else {
      this.draft = { ...draft, anchors, pointer: anchor, pressedAt: point }
    }
    this.invalidate(false)
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    const point = this.local(event)
    const touch = event.pointerType === 'touch'
    this.pointer = { ...point, touch }
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, point)
    const gesture = this.gesture
    const total = this.data.candles.length

    if (gesture?.type === 'pinch') {
      const [first, second] = [...this.pointers.values()]
      if (first && second) {
        const factor = gesture.distance / Math.max(1, distance(first, second))
        this.setView(zoomView(gesture.view, factor, gesture.ratio, total))
      }
    } else if (gesture?.type === 'pan') {
      const slot = this.plot.width / this.view.bars
      const dx = point.x - gesture.last.x
      if (this.manual) this.shiftPrice(point.y - gesture.last.y)
      const elapsed = Math.max(1, event.timeStamp - gesture.time)
      // Velocity in bars per 60Hz frame, smoothed so one jittery sample cannot fling.
      gesture.velocity = gesture.velocity * 0.4 + ((-dx / slot) * (16 / elapsed)) * 0.6
      gesture.last = point
      gesture.time = event.timeStamp
      if (dx !== 0) this.setView(panView(this.view, -dx / slot, total))
      else this.invalidate()
    } else if (gesture?.type === 'price-axis') {
      const { extent } = gesture
      this.setManual(this.scaleExtent(extent, Math.exp((point.y - gesture.startY) * 0.005)))
      this.invalidate()
    } else if (gesture?.type === 'time-axis') {
      this.setView(zoomView(gesture.view, Math.exp((gesture.startX - point.x) * 0.005), 1, total))
    } else if (gesture?.type === 'erase') {
      this.erase(point)
    } else if (gesture?.type === 'move' || gesture?.type === 'handle') {
      this.dragDrawing(gesture, point, event)
    } else if (this.draft) {
      const free = gesture?.type === 'freehand'
      const anchor = this.anchorAt(this.constrain(point, this.draft.anchors.at(-1), event.shiftKey), event, free)
      if (free) this.draft.anchors.push(anchor)
      this.draft.pointer = anchor
    } else if (this.measure && !this.measure.done) {
      this.measure.end = this.anchorAt(point, event)
    } else if (this.data.tool === 'cursor' && !touch) {
      const onHandle = this.handleAt(point, 6) >= 0
      const hit = this.data.locked ? null : this.drawingAt(point, 6)
      this.hovered = hit?.id ?? null
      const region = this.region(point)
      this.host.style.cursor = onHandle
        ? 'grab'
        : hit
          ? 'pointer'
          : region === 'price-axis'
            ? 'ns-resize'
            : region === 'time-axis'
              ? 'ew-resize'
              : 'crosshair'
    }
    this.reportHover()
    this.invalidate(false)
  }

  private dragDrawing(gesture: Extract<Gesture, { type: 'move' | 'handle' }>, point: Point, event: PointerEvent): void {
    const { candles } = this.data
    if (gesture.type === 'handle') {
      const other = gesture.original.points[gesture.index === 0 ? 1 : 0]
      const anchor = this.anchorAt(this.constrain(point, other, event.shiftKey), event)
      const points = gesture.original.points.map((p, i) => (i === gesture.index ? anchor : p))
      gesture.current = { ...gesture.original, points }
      gesture.moved = true
      return
    }
    if (!gesture.moved && distance(point, gesture.start) < 3) return
    gesture.moved = true
    const env = this.env()
    const bars = Math.round(env.index(point.x) - env.index(gesture.start.x))
    const dy = point.y - gesture.start.y
    gesture.current = {
      ...gesture.original,
      // Move in pixels so shapes keep their form on a log scale too.
      points: gesture.original.points.map((p) => ({
        time: indexToTime(timeToIndex(p.time, candles) + bars, candles),
        price: env.price(env.y(p.price) + dy),
      })),
    }
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    const point = this.local(event)
    if (!this.pointers.delete(event.pointerId)) return
    const gesture = this.gesture
    this.gesture = null

    if (gesture?.type === 'pan') {
      // A pause before release means the user stopped, not flicked.
      if (event.timeStamp - gesture.time < 60) this.fling(gesture.velocity)
    } else if ((gesture?.type === 'move' || gesture?.type === 'handle') && gesture.moved) {
      // Another pane may have edited or locked it while this drag was running.
      if (this.drawings.includes(gesture.original) && !gesture.original.locked && !this.data.locked) {
        this.replace(this.drawings.map((d) => (d === gesture.original ? gesture.current : d)))
      }
    } else if (this.draft) {
      const tool = TOOLS[this.draft.kind]
      if (gesture?.type === 'freehand') {
        if (this.draft.anchors.length > 1) this.place(this.draft, this.draft.anchors)
        else this.draft = null
      } else if (tool.points === 2 && this.draft.anchors.length === 1 && distance(point, this.draft.pressedAt) > CLICK_SLOP) {
        // Press, drag, release draws a two-point shape in one motion.
        this.place(this.draft, [...this.draft.anchors, this.anchorAt(this.constrain(point, this.draft.anchors[0], event.shiftKey), event)])
      }
    } else if (this.measure && !this.measure.done) {
      // From where the pointer went down: the magnet may have moved the anchor away from it.
      if (distance(point, this.measure.pressed) > CLICK_SLOP) {
        this.measure = { ...this.measure, end: this.anchorAt(point, event), done: true }
        this.finishMeasure()
      }
    }

    // A finger has no hover: leave no crosshair behind.
    if (event.pointerType === 'touch' && !this.draft) {
      this.pointer = null
      this.reportHover()
    }
    this.invalidate(false)
  }

  /** The browser took the gesture away: discard it, commit nothing. */
  private readonly onPointerCancel = (event: PointerEvent): void => {
    if (!this.pointers.delete(event.pointerId)) return
    this.gesture = null
    this.draft = null
    this.measure = null
    this.pointer = null
    this.reportHover()
    this.invalidate()
  }

  private readonly onPointerLeave = (): void => {
    if (this.gesture) return
    this.pointer = null
    this.hovered = null
    this.reportHover()
    this.invalidate(false)
  }

  private readonly onDoubleClick = (event: MouseEvent): void => {
    const point = this.local(event)
    const region = this.region(point)
    if (region === 'price-axis') this.autoScale()
    else if (region === 'time-axis') this.reset()
  }

  private readonly onContextMenu = (event: Event): void => {
    event.preventDefault()
    if (!this.draft) return
    if (TOOLS[this.draft.kind].points === 'multi') this.finishOpenEnded()
    else this.cancel()
  }

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault()
    if (this.data.candles.length === 0) return
    cancelAnimationFrame(this.momentum)
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1
    const dx = event.deltaX * unit
    const dy = event.deltaY * unit
    const point = this.local(event)
    const total = this.data.candles.length

    if (this.region(point) === 'price-axis') {
      this.setManual(this.scaleExtent(this.extent(), Math.exp(clamp(dy, -200, 200) * 0.0015)))
      this.invalidate()
    } else if (event.shiftKey || Math.abs(dx) > Math.abs(dy)) {
      const slot = this.plot.width / this.view.bars
      this.setView(panView(this.view, (dx || dy) / slot, total))
    } else {
      // Plain wheel keeps the right edge; Ctrl (or a trackpad pinch) zooms at the pointer.
      const ratio = event.ctrlKey || event.metaKey ? (point.x - this.plot.x) / this.plot.width : 1
      const speed = event.ctrlKey ? 0.01 : 0.0015
      this.setView(zoomView(this.view, Math.exp(clamp(dy, -240, 240) * speed), ratio, total))
    }
    this.reportHover()
  }

  private fling(velocity: number): void {
    let speed = velocity
    const step = () => {
      speed *= FRICTION
      if (Math.abs(speed) < 0.02) return
      const before = this.view.offset
      this.setView(panView(this.view, speed, this.data.candles.length))
      if (this.view.offset !== before) this.momentum = requestAnimationFrame(step)
    }
    if (Math.abs(speed) > 0.1) this.momentum = requestAnimationFrame(step)
  }

  private modesChanged(): void {
    this.events.onModes(this.modes)
  }

  /** A manual price range; extreme drags that overflow are ignored. */
  private setManual(extent: PriceExtent): void {
    if (!Number.isFinite(extent.min) || !Number.isFinite(extent.max) || extent.max <= extent.min) return
    const changed = this.manual === null
    this.manual = extent
    if (changed) this.modesChanged()
  }

  private scaleExtent(extent: PriceExtent, factor: number): PriceExtent {
    const plot = this.main
    // Scaling in pixel space works for linear and log axes alike.
    const center = plot.y + plot.height / 2
    const half = (plot.height / 2) * factor
    const current = { ...extent, log: this.log }
    return { min: yToPrice(center + half, current, plot), max: yToPrice(center - half, current, plot) }
  }

  private shiftPrice(dy: number): void {
    const plot = this.main
    const current = this.extent()
    this.setManual({
      min: yToPrice(plot.y + plot.height - dy, current, plot),
      max: yToPrice(plot.y - dy, current, plot),
    })
  }

  private erase(point: Point): void {
    const hit = this.drawingAt(point, 6)
    if (hit && !hit.locked && !this.data.locked) this.replace(this.drawings.filter((d) => d.id !== hit.id))
  }

  private setView(view: View): void {
    this.following = null
    this.view = view
    this.events.onUserView()
    const { candles } = this.data
    const window = viewWindow(view, candles.length)
    if (window.from < 30) this.events.onNeedHistory()
    this.invalidate()
    // The pointer now rests on another moment.
    this.reportCrosshair()
    if (candles.length === 0) return
    const range = { from: indexToTime(window.from, candles), to: indexToTime(window.to, candles) }
    for (const listener of this.rangeListeners) listener(range)
  }

  private reportCrosshair(): void {
    const { pointer } = this
    let at: Crosshair | null = null
    if (pointer && this.data.candles.length > 0 && this.region(pointer) === 'plot') {
      const env = this.env()
      const { main } = this
      const inMain = pointer.y >= main.y && pointer.y <= main.y + main.height
      const time = indexToTime(Math.round(env.index(pointer.x)), this.data.candles)
      at = { symbol: this.data.symbol, time, price: inMain ? env.price(pointer.y) : null }
      this.remote = null
    }
    // A chart without the pointer must not clear what another one is showing.
    if (at === null && !this.sendingCrosshair) return
    this.sendingCrosshair = at !== null
    for (const listener of this.crosshairListeners) listener(at)
  }

  private reportHover(): void {
    this.reportCrosshair()
    let index: number | null = null
    if (this.pointer && this.region(this.pointer) === 'plot') {
      const at = Math.round(this.env().index(this.pointer.x))
      index = this.data.candles[at] ? at : null
    }
    if (index === this.hoverIndex) return
    this.hoverIndex = index
    this.events.onHover(index)
  }

  // ——— painting ———

  private invalidate(base = true): void {
    if (base) this.paintedExtent = null
    this.baseDirty ||= base
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.paint()
    })
  }

  private paint(): void {
    if (this.width < 2 || this.height < 2) return
    const extent = this.extent()
    this.paintedExtent = extent
    if (this.baseDirty) this.paintBase(extent)
    this.baseDirty = false
    this.paintTop(extent)
    for (const listener of this.painted) listener()
  }

  private context(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
    const dpr = window.devicePixelRatio || 1
    const width = Math.round(this.width * dpr)
    const height = Math.round(this.height * dpr)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    const ctx = canvas.getContext('2d')
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
    return ctx
  }

  private paintBase(extent: PriceExtent): void {
    const ctx = this.context(this.base)
    if (!ctx) return
    const { candles, overlays, studies, countdown, chartType } = this.data
    if (candles.length === 0) {
      ctx.clearRect(0, 0, this.width, this.height)
      return
    }
    const { from, to } = viewWindow(this.view, candles.length)
    const plot = this.plot
    const interval = barInterval(candles)
    renderChart(ctx, {
      width: this.width,
      height: this.height,
      plot,
      // Smoothing restyles the series; drawings and the magnet keep real prices.
      candles: chartType === 'heikin-ashi' ? this.smoothed(candles) : candles,
      from,
      to,
      extent,
      priceTicks: niceTicks(extent.min, extent.max, Math.max(3, Math.floor(this.main.height / 56))),
      timeTicks: timeTicks(
        Math.ceil(from),
        Math.floor(to),
        (i) => indexToTime(i, candles),
        interval,
        (90 / plot.width) * this.view.bars,
      ),
      overlays,
      studies,
      countdown,
      chartType,
      lastBar: candles.at(-1),
      theme: this.palette,
    })
  }

  private smoothed(candles: readonly Candle[]): readonly Candle[] {
    if (this.smoothCache?.source !== candles) this.smoothCache = { source: candles, result: heikinAshi(candles) }
    return this.smoothCache.result
  }

  private paintTop(extent: PriceExtent): void {
    const ctx = this.context(this.top)
    if (!ctx) return
    ctx.clearRect(0, 0, this.width, this.height)
    const { candles, hidden, tool } = this.data
    if (candles.length === 0) return
    const env = this.env(extent)
    const main = env.plot

    ctx.save()
    ctx.beginPath()
    ctx.rect(main.x, main.y, main.width, main.height)
    ctx.clip()
    if (!hidden) {
      const gesture = this.gesture
      const dragged = gesture?.type === 'move' || gesture?.type === 'handle' ? gesture.current : null
      const now = performance.now()
      let animating = false
      for (const stored of this.drawings) {
        const drawing = stored.id === dragged?.id ? dragged : stored
        const active = drawing.id === this.selected
        const shapes = shapesFor(drawing, env)
        const reveal = this.reveals.get(drawing.id)
        ctx.save()
        if (reveal) {
          reveal.start ??= now + reveal.delay
          const progress = clamp((now - reveal.start) / REVEAL_MS, 0, 1)
          if (progress === 1) this.reveals.delete(drawing.id)
          else {
            animating = true
            const [left, right] = xSpan(shapes, main)
            ctx.beginPath()
            ctx.rect(main.x, main.y, left - main.x + (right - left) * (1 - (1 - progress) ** 3), main.height)
            ctx.clip()
            ctx.shadowColor = drawing.color
            ctx.shadowBlur = 16 * (1 - progress)
          }
        }
        if (!reveal || now >= (reveal.start ?? now)) {
          paintShapes(ctx, shapes, drawing, main, drawing.id === this.hovered && !active ? 0.75 : 0)
        }
        ctx.restore()
        if (active || drawing.id === this.hovered) this.paintHandles(ctx, drawing, env, active)
      }
      if (animating) this.invalidate(false)
    }
    if (this.draft) {
      const { kind, anchors, pointer } = this.draft
      const free = TOOLS[kind].points === 'free'
      const preview = newStyledDrawing(kind, free ? anchors : [...anchors, pointer], 'draft')
      const shapes = shapesFor(preview, env)
      paintShapes(ctx, shapes, preview, main, 0)
      if (!free) this.paintHandles(ctx, preview, env, true)
    }
    const { start, end } = this.measure ?? {}
    // Until the pointer has moved there is nothing to read.
    if (this.measure && (start?.time !== end?.time || start?.price !== end?.price)) {
      const rising = this.measure.end.price >= this.measure.start.price
      const ruler = {
        ...newDrawing('date-price-range', [this.measure.start, this.measure.end], 'measure'),
        color: rising ? MEASURE_UP : this.palette.down,
      }
      paintShapes(ctx, shapesFor(ruler, env), ruler, main, 0)
    }
    ctx.restore()

    // Selected anchors are read off the axes.
    const selection = this.selection
    if (selection && !hidden && TOOLS[selection.kind].points !== 'free') {
      for (const handle of handlesFor(selection, env)) {
        this.priceTag(ctx, main, handle.y, env.formatPrice(handle.price), SELECTION)
      }
    }

    const pointer = this.pointer
    if (!pointer) this.paintRemote(ctx, env)
    if (!pointer || this.region(pointer) !== 'plot' || tool === 'eraser') return
    // The vertical line snaps to the bar; the horizontal one follows the pointer.
    const index = Math.round(env.index(pointer.x))
    const x = Math.round(env.x(index)) + 0.5
    const y = Math.round(pointer.y) + 0.5
    const inMain = pointer.y >= main.y && pointer.y <= main.y + main.height
    this.paintCrosshair(ctx, x, inMain ? y : null, index, inMain ? formatPrice(yToPrice(y, extent, main)) : '')
    if (!inMain) this.paintLevel(ctx, y)
  }

  private paintLevel(ctx: CanvasRenderingContext2D, y: number): void {
    const plot = this.plot
    ctx.strokeStyle = this.palette.crosshair
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(plot.x, y)
    ctx.lineTo(plot.x + plot.width, y)
    ctx.stroke()
    ctx.setLineDash([])
  }

  /** Another chart's pointer: the same moment, and the same price on the same market. */
  private paintRemote(ctx: CanvasRenderingContext2D, env: ToolEnv): void {
    const { candles, symbol } = this.data
    if (!this.remote || candles.length === 0) return
    // The bar that contains the moment, whatever this chart's interval.
    const index = Math.floor(timeToIndex(this.remote.time, candles) + 1e-6)
    const x = Math.round(env.x(index)) + 0.5
    const { plot, main } = this
    if (x < plot.x || x > plot.x + plot.width) return
    const price = this.remote.symbol === symbol ? this.remote.price : null
    const at = price === null ? null : Math.round(env.y(price)) + 0.5
    const y = at !== null && at >= main.y && at <= main.y + main.height ? at : null
    this.paintCrosshair(ctx, x, y, index, y === null || price === null ? '' : formatPrice(price))
  }

  /** The dashed lines with their time and price tags. */
  private paintCrosshair(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number | null,
    index: number,
    price: string,
  ): void {
    const { candles } = this.data
    const { plot, main } = this
    ctx.strokeStyle = this.palette.crosshair
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(x, plot.y)
    ctx.lineTo(x, plot.y + plot.height)
    ctx.stroke()
    ctx.setLineDash([])
    if (y !== null) {
      this.paintLevel(ctx, y)
      this.priceTag(ctx, main, y, price, this.palette.labelBackground)
    }

    const label = formatCrosshairTime(indexToTime(index, candles), barInterval(candles))
    ctx.font = FONT
    const width = ctx.measureText(label).width + 16
    const left = clamp(x - width / 2, plot.x, plot.x + plot.width - width)
    ctx.fillStyle = this.palette.labelBackground
    ctx.fillRect(left, plot.y + plot.height + 1, width, 20)
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, left + width / 2, plot.y + plot.height + 11.5)
  }

  private priceTag(ctx: CanvasRenderingContext2D, main: PlotRect, y: number, text: string, color: string): void {
    if (y < main.y || y > main.y + main.height) return
    const left = main.x + main.width
    ctx.fillStyle = color
    ctx.fillRect(left + 1, y - 9, this.width - left - 1, 18)
    ctx.fillStyle = '#ffffff'
    ctx.font = FONT
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, left + 8, y + 0.5)
  }

  private paintHandles(ctx: CanvasRenderingContext2D, drawing: Drawing, env: ToolEnv, active: boolean): void {
    if (TOOLS[drawing.kind].points === 'free') return
    const radius = this.pointer?.touch ? 8 : 4.5
    ctx.setLineDash([])
    ctx.lineWidth = 1.5
    ctx.strokeStyle = drawing.locked ? this.palette.text : SELECTION
    ctx.fillStyle = this.palette.background
    for (const handle of handlesFor(drawing, env)) {
      ctx.beginPath()
      ctx.arc(handle.x, handle.y, active ? radius : radius - 1, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
  }

  private listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
  ): void {
    target.addEventListener(type, handler, { passive: false })
    this.cleanup.push(() => target.removeEventListener(type, handler))
  }
}
