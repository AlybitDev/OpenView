import type { AgentCommand, AgentDrawing, Candle, Interval } from '@openview/shared'
import { newStyledDrawing } from './templateStore'
import { barInterval } from '../chart/drawing/geometry'
import { isDrawingKind, TOOLS } from '../chart/drawing/registry'
import type { Drawing } from '../chart/drawing/types'
import type { DrawingStore } from './drawingStore'

/** What a command can see and change. */
export interface AgentChart {
  symbol: string
  interval: Interval
  candles: readonly Candle[]
  store: Pick<DrawingStore, 'get' | 'commit'>
  /** Candles of another open chart, when one shows that market. */
  candlesFor?(symbol: string): readonly Candle[] | undefined
  /** Whether every open chart has its candles. */
  ready?(): boolean
  /** Animates drawings that are about to appear. */
  reveal(symbol: string, ids: string[]): void
  notify(message: string): void
  newId(): string
}

/** Bars a long or short position spans when only its prices are given. */
const POSITION_BARS = 30
const TEN_YEARS = 10 * 365 * 86_400_000
const LOADING = 'The chart is still loading. Try again in a moment.'

interface Market {
  symbol: string
  interval: Interval
}

/**
 * Applies a symbol and interval to the active pane, and each to the other panes
 * only when that setting is synchronised. Unchanged panes keep their identity.
 */
export function patchPanes<Pane extends Market>(
  panes: readonly Pane[],
  active: number,
  patch: Partial<Market>,
  sync: { symbol: boolean; interval: boolean },
): Pane[] {
  return panes.map((pane, index) => {
    const symbol = (index === active || sync.symbol ? patch.symbol : undefined) ?? pane.symbol
    const interval = (index === active || sync.interval ? patch.interval : undefined) ?? pane.interval
    return symbol === pane.symbol && interval === pane.interval ? pane : { ...pane, symbol, interval }
  })
}

const plural = (count: number) => `${count} drawing${count === 1 ? '' : 's'}`

const summary = (drawing: Drawing) => ({
  id: drawing.id,
  tool: drawing.kind,
  points: drawing.points,
  ...(drawing.text ? { text: drawing.text } : {}),
  drawnBy: drawing.agent ? 'assistant' : 'user',
  ...(drawing.locked ? { locked: true } : {}),
})

function build(request: AgentDrawing, chart: AgentChart, candles: readonly Candle[]): Drawing {
  if (!isDrawingKind(request.tool)) throw new Error(`Unknown tool "${request.tool}"; see list_tools.`)
  const tool = TOOLS[request.tool]
  const newest = candles.at(-1)?.time
  const points = request.points.map((point) => {
    const time = point.time ?? newest
    if (time === undefined) throw new Error(LOADING)
    // Far-off anchors are mistakes, and cost the renderer dearly.
    if (time < 0 || time > Date.now() + TEN_YEARS) throw new Error('time is out of range; use ms since 1970.')
    if (Math.abs(point.price) > 1e12) throw new Error('price is out of range.')
    return { time, price: point.price }
  })

  const [entry] = points
  // Positions are entry, target, stop and the right edge of the box.
  if (tool.complete && points.length === 3 && entry) {
    if (candles.length < 2) throw new Error(LOADING)
    const step = barInterval(candles)
    points.push({ time: entry.time + POSITION_BARS * step, price: entry.price })
  }
  const needed = tool.complete ? 4 : tool.points
  if (typeof needed === 'number' ? points.length !== needed : points.length < 2) {
    const wanted = tool.complete ? '3 (entry, target, stop)' : typeof needed === 'number' ? needed : 'at least 2'
    throw new Error(`${request.tool} needs ${wanted} points.`)
  }

  const drawing = newStyledDrawing(request.tool, points, chart.newId(), request.text)
  return {
    ...drawing,
    agent: true,
    ...(request.color ? { color: request.color } : {}),
    ...(request.width ? { width: request.width } : {}),
    ...(request.style ? { style: request.style } : {}),
  }
}

/** Runs one assistant command against the open chart. Errors go back to the assistant. */
export function runAgentCommand(command: AgentCommand, chart: AgentChart): unknown {
  if (command.type === 'get_chart') {
    return {
      symbol: chart.symbol,
      interval: chart.interval,
      lastPrice: chart.candles.at(-1)?.close,
      lastTime: chart.candles.at(-1)?.time,
      drawings: chart.store.get(chart.symbol).map(summary),
    }
  }
  if (command.type === 'list_tools') {
    return Object.entries(TOOLS).map(([id, tool]) => ({
      id,
      name: tool.label,
      points: tool.complete ? 3 : tool.points === 'free' || tool.points === 'multi' ? '2 or more' : tool.points,
    }))
  }
  // Workspace actions are handled by runWorkspaceAction.
  if (command.type === 'workspace') throw new Error('Not a chart command.')

  const symbol = command.symbol ?? chart.symbol
  const current = chart.store.get(symbol)

  if (command.type === 'list_drawings') return { symbol, drawings: current.map(summary) }

  if (command.type === 'draw') {
    const own = symbol === chart.symbol ? chart.candles : chart.candlesFor?.(symbol)
    if (!own && command.drawings.some((d) => d.points.some((p) => p.time === undefined))) {
      throw new Error(`No chart shows ${symbol}. Give every point a time, or open it first.`)
    }
    // All or nothing: a bad entry must not leave half a sketch behind.
    const added = command.drawings.map((request) => build(request, chart, own ?? chart.candles))
    chart.reveal(symbol, added.map((drawing) => drawing.id))
    chart.store.commit(symbol, [...current, ...added])
    chart.notify(`Assistant added ${plural(added.length)} to ${symbol}`)
    return { symbol, added: added.map(summary) }
  }

  const { ids } = command
  const kept = current.filter((d) => d.locked || (ids ? !ids.includes(d.id) : !d.agent))
  const removed = current.length - kept.length
  if (removed > 0) {
    chart.store.commit(symbol, kept)
    chart.notify(`Assistant removed ${plural(removed)} from ${symbol}`)
  }
  return { symbol, removed }
}
