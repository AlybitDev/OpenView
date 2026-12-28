import type { PlotRect } from '../scales'
import type { Candle } from '../types'

/** A persisted anchor. Time and price are stable across zoom, history and timeframes. */
export interface Anchor {
  time: number
  price: number
}

export type LineStyle = 'solid' | 'dashed' | 'dotted'

export interface Drawing {
  id: string
  kind: DrawingKind
  points: Anchor[]
  color: string
  width: number
  style: LineStyle
  text?: string
  locked?: boolean
  /** Ratios shown by a levelled tool; unset means the tool's own. */
  levels?: number[]
  /** A picture, as a `data:image/…` address. */
  src?: string
  /** Drawn by the assistant. */
  agent?: boolean
}

export interface Point {
  x: number
  y: number
}

/** A screen anchor that still knows the data it stands for. */
export interface Handle extends Point {
  index: number
  price: number
}

export interface ToolEnv {
  plot: PlotRect
  candles: readonly Candle[]
  x: (index: number) => number
  y: (price: number) => number
  price: (y: number) => number
  index: (x: number) => number
  formatPrice: (price: number) => string
}

export interface Stroke {
  color?: string
  width?: number
  style?: LineStyle
}

/**
 * What a tool draws. The renderer and the hit tester only understand these, so
 * a new tool is a function from anchors to shapes and nothing else.
 */
export type Shape =
  | (Stroke & {
      type: 'line'
      a: Point
      b: Point
      /** Continue the line to the plot edge beyond `a`, `b` or both. */
      extend?: 'a' | 'b' | 'both'
      arrow?: boolean
    })
  | (Stroke & {
      type: 'path'
      points: readonly Point[]
      closed?: boolean
      /** Fill colour; omitted means no fill. */
      fill?: string
      /** Set false for a fill without an outline. */
      stroke?: boolean
      alpha?: number
    })
  /** A picture stretched between two corners. */
  | (Stroke & { type: 'image'; a: Point; b: Point; src: string })
  | {
      type: 'text'
      at: Point
      text: string
      align?: 'left' | 'center' | 'right'
      baseline?: 'top' | 'middle' | 'bottom'
      color?: string
      background?: string
      size?: number
    }

export type DrawingKind =
  | 'trendline' | 'ray' | 'info-line' | 'extended' | 'angle'
  | 'horizontal' | 'horizontal-ray' | 'vertical' | 'crossline'
  | 'parallel-channel' | 'regression-trend' | 'flat-top-bottom' | 'disjoint-channel'
  | 'pitchfork' | 'schiff-pitchfork' | 'modified-schiff-pitchfork' | 'inside-pitchfork'
  | 'fibonacci' | 'fib-extension' | 'fib-channel' | 'fib-time-zone' | 'fib-fan'
  | 'fib-time' | 'fib-circles' | 'fib-spiral' | 'fib-arcs' | 'fib-wedge' | 'pitchfan'
  | 'gann-box' | 'gann-square-fixed' | 'gann-square' | 'gann-fan'
  | 'xabcd' | 'cypher' | 'head-shoulders' | 'abcd' | 'triangle-pattern' | 'three-drives'
  | 'elliott-impulse' | 'elliott-correction' | 'elliott-triangle' | 'elliott-double' | 'elliott-triple'
  | 'cyclic-lines' | 'time-cycles' | 'sine-line'
  | 'long-position' | 'short-position' | 'forecast' | 'bars-pattern' | 'ghost-feed' | 'sector'
  | 'anchored-vwap' | 'fixed-volume-profile' | 'anchored-volume-profile'
  | 'price-range' | 'date-range' | 'date-price-range'
  | 'brush' | 'highlighter' | 'arrow-marker' | 'arrow' | 'arrow-up' | 'arrow-down'
  | 'rectangle' | 'rotated-rectangle' | 'path' | 'circle' | 'ellipse' | 'polyline' | 'triangle'
  | 'arc' | 'curve' | 'double-curve'
  | 'text' | 'anchored-text' | 'note' | 'price-note' | 'pin' | 'callout' | 'comment'
  | 'price-label' | 'signpost' | 'flag' | 'emoji' | 'table' | 'image' | 'sticker' | 'icon'

export interface ToolDefinition {
  label: string
  /**
   * How the tool is placed: a fixed number of clicks, `free` for a press-drag
   * stroke, or `multi` for clicks until a double-click.
   */
  points: number | 'free' | 'multi'
  shapes: (handles: readonly Handle[], env: ToolEnv, drawing: Drawing) => Shape[]
  /** Turns the clicked anchors into the stored ones (e.g. default targets). */
  complete?: (handles: Handle[], env: ToolEnv) => { index: number; price: number }[]
  /** The ratios a levelled tool starts with; their presence makes them editable. */
  levels?: readonly number[]
  /** Text of several lines. */
  multiline?: boolean
  /** Texts to pick from; the toolbar offers them as buttons. */
  choices?: readonly string[]
  /** Default text; its presence makes the drawing's text editable. */
  text?: string
  color?: string
  width?: number
}
