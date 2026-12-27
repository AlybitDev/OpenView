import type { AgentCommand, AgentDrawing, Candle, Interval } from '@openview/shared'
import { barInterval } from '../chart/drawing/geometry'
import { isDrawingKind, newDrawing, TOOLS } from '../chart/drawing/registry'
import type { Drawing } from '../chart/drawing/types'
import type { DrawingStore } from './drawingStore'

/** What a command can see and change. */
export interface AgentChart {
  symbol: string
  interval: Interval
  candles: readonly Candle[]
  store: Pick<DrawingStore, 'get' | 'commit'>
  setChart(symbol: string | undefined, interval: Interval | undefined): void
  /** Animates drawings that are about to appear. */
  reveal(ids: string[]): void
  notify(message: string): void
  newId(): string
}

/** Bars a long or short position spans when only its prices are given. */
const POSITION_BARS = 30

const plural = (count: number) => `${count} drawing${count === 1 ? '' : 's'}`

const summary = (drawing: Drawing) => ({
  id: drawing.id,
  tool: drawing.kind,
  points: drawing.points,
  ...(drawing.text ? { text: drawing.text } : {}),
  drawnBy: drawing.agent ? 'assistant' : 'user',
  ...(drawing.locked ? { locked: true } : {}),
})

function build(request: AgentDrawing, chart: AgentChart): Drawing {
  if (!isDrawingKind(request.tool)) throw new Error(`Unknown tool "${request.tool}"; see list_tools.`)
  const tool = TOOLS[request.tool]
  const newest = chart.candles.at(-1)?.time ?? Date.now()
  const points = request.points.map((point) => ({ time: point.time ?? newest, price: point.price }))

  const [entry] = points
  // Positions are entry, target, stop and the right edge of the box.
  if (tool.complete && points.length === 3 && entry) {
    const step = chart.candles.length > 1 ? barInterval(chart.candles) : 60_000
    points.push({ time: entry.time + POSITION_BARS * step, price: entry.price })
  }
  const needed = tool.complete ? 4 : tool.points
  if (typeof needed === 'number' ? points.length !== needed : points.length < 2) {
    const wanted = tool.complete ? '3 (entry, target, stop)' : typeof needed === 'number' ? needed : 'at least 2'
    throw new Error(`${request.tool} needs ${wanted} points.`)
  }

  const drawing = newDrawing(request.tool, points, chart.newId(), request.text)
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
  if (command.type === 'set_chart') {
    chart.setChart(command.symbol, command.interval)
    return { symbol: command.symbol ?? chart.symbol, interval: command.interval ?? chart.interval }
  }

  const symbol = command.symbol ?? chart.symbol
  const current = chart.store.get(symbol)

  if (command.type === 'list_drawings') return { symbol, drawings: current.map(summary) }

  if (command.type === 'draw') {
    if (symbol !== chart.symbol && command.drawings.some((d) => d.points.some((p) => p.time === undefined))) {
      throw new Error(`The chart shows ${chart.symbol}. Give every point a time, or switch with set_chart first.`)
    }
    // All or nothing: a bad entry must not leave half a sketch behind.
    const added = command.drawings.map((request) => build(request, chart))
    chart.reveal(added.map((drawing) => drawing.id))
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
