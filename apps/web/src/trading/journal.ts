/**
 * The trade journal: one entry per trade, from flat back to flat, with how its
 * stop and target moved. Built from the account alone, so it records trades the
 * same way whoever made them, and recording twice changes nothing.
 */
import type { Fill, FillReason, PaperState } from './engine.ts'

export type TradeMode = 'live' | 'replay'

export interface LevelMove {
  time: number
  /** `null` when the level was removed. */
  price: number | null
}

export interface Trade {
  id: string
  mode: TradeMode
  symbol: string
  side: 'long' | 'short'
  openedAt: number
  /** Average price in, and the largest size held. */
  entry: number
  qty: number
  closedAt?: number
  exit?: number
  /** Realised so far, after commission. */
  pnl: number
  exitReason?: FillReason | 'reset'
  stops: LevelMove[]
  targets: LevelMove[]
  /** Why the trade was taken, in the trader's words. */
  reason?: string
  /** A small picture of the chart at the entry. */
  image?: string
}

export const MAX_REASON = 500
/** As many fills as the account keeps; an older trade's start may be gone. */
const ACCOUNT_FILLS = 500
const tidy = (value: number) => Math.round(value * 1e8) / 1e8

type Segment = Pick<Trade, 'side' | 'openedAt' | 'entry' | 'qty' | 'closedAt' | 'exit' | 'pnl' | 'exitReason' | 'symbol'> & {
  firstFill: string
}

/** Parts one market's fills, oldest first, into trades. */
function segments(fills: readonly Fill[]): Segment[] {
  const result: Segment[] = []
  let held = 0
  let open: (Segment & { inQty: number; outQty: number }) | null = null
  const start = (fill: Fill, qty: number, pnl: number) => ({
    firstFill: `${fill.id}:${fill.time}`,
    symbol: fill.symbol,
    side: fill.side === 'buy' ? ('long' as const) : ('short' as const),
    openedAt: fill.time,
    entry: fill.price,
    qty,
    pnl,
    inQty: qty,
    outQty: 0,
  })
  for (const fill of fills) {
    const change = fill.side === 'buy' ? fill.qty : -fill.qty
    if (!open) {
      open = start(fill, fill.qty, fill.pnl)
      held = change
      continue
    }
    const before = held
    held = tidy(held + change)
    open.pnl += fill.pnl
    if (before * change > 0) {
      open.entry = (open.entry * open.inQty + fill.price * fill.qty) / (open.inQty + fill.qty)
      open.inQty += fill.qty
      open.qty = Math.max(open.qty, Math.abs(held))
      continue
    }
    const closing = Math.min(Math.abs(before), fill.qty)
    open.exit = ((open.exit ?? 0) * open.outQty + fill.price * closing) / (open.outQty + closing)
    open.outQty += closing
    if (held === 0 || Math.sign(held) !== Math.sign(before)) {
      open.closedAt = fill.time
      open.exitReason = fill.reason
      result.push(open)
      // A reversal's remainder is a new trade; its cost went with the close.
      open = held === 0 ? null : start(fill, Math.abs(held), 0)
    }
  }
  if (open) result.push(open)
  return result
}

function moved(moves: readonly LevelMove[], price: number | undefined, time: number): LevelMove[] {
  const last = moves.at(-1)
  if ((last?.price ?? undefined) === price) return moves as LevelMove[]
  return [...moves, { time, price: price ?? null }]
}

export interface RecordContext {
  mode: TradeMode
  /** Tells apart accounts that start over, such as each practice session. */
  session?: string
  now: number
  /** Asked once for each trade seen for the first time. */
  reasonFor?: (symbol: string) => string | undefined
}

/** The journal brought up to date with an account; the same array if nothing changed. */
export function recordAccount(journal: readonly Trade[], account: PaperState, context: RecordContext): Trade[] {
  const { mode, session = '', now } = context
  const prefix = `${mode}:${session}:`
  const known = new Map(journal.map((trade) => [trade.id, trade]))
  const seen = new Set<string>()
  const added: Trade[] = []
  let changed = false

  const bySymbol = new Map<string, Fill[]>()
  // The account lists the newest first.
  for (const fill of [...account.fills].reverse()) {
    bySymbol.set(fill.symbol, [...(bySymbol.get(fill.symbol) ?? []), fill])
  }

  for (const [symbol, fills] of bySymbol) {
    const position = account.positions.find((candidate) => candidate.symbol === symbol)
    for (const [index, segment] of segments(fills).entries()) {
      const { firstFill, ...facts } = segment
      const id = `${prefix}${symbol}:${firstFill}`
      seen.add(id)
      const before = known.get(id)
      if (!before && index === 0 && account.fills.length >= ACCOUNT_FILLS) continue
      const { inQty: _in, outQty: _out, ...trade } = facts as typeof facts & { inQty?: number; outQty?: number }
      let next: Trade = { stops: [], targets: [], ...before, ...trade, id, mode }
      if (segment.closedAt === undefined && position) {
        next.stops = moved(next.stops, position.stopLoss, now)
        next.targets = moved(next.targets, position.takeProfit, now)
      }
      if (!before) {
        const reason = context.reasonFor?.(symbol)
        if (reason) next = { ...next, reason: reason.slice(0, MAX_REASON) }
        added.push(next)
      } else if (JSON.stringify(before) !== JSON.stringify(next)) {
        known.set(id, next)
        changed = true
      }
    }
  }

  // An account that was reset leaves no fills to close its trades with.
  for (const trade of journal) {
    if (trade.id.startsWith(prefix) && trade.closedAt === undefined && !seen.has(trade.id)) {
      known.set(trade.id, { ...trade, closedAt: now, exitReason: 'reset' })
      changed = true
    }
  }

  if (!changed && added.length === 0) return journal as Trade[]
  return [...added.reverse(), ...journal.map((trade) => known.get(trade.id) as Trade)].sort(
    (a, b) => b.openedAt - a.openedAt,
  )
}

/** Times a stop was moved to risk more, or taken away. */
export function widenedStops(trade: Trade): number {
  let count = 0
  for (let i = 1; i < trade.stops.length; i += 1) {
    const from = trade.stops[i - 1]?.price ?? null
    const to = trade.stops[i]?.price ?? null
    if (from !== null && (to === null || (trade.side === 'long' ? to < from : to > from))) count += 1
  }
  return count
}

export interface JournalStats {
  trades: number
  wins: number
  winRate: number
  pnl: number
  averageWin: number
  averageLoss: number
  /** Habits worth a second look, in plain words. */
  observations: string[]
}

const average = (values: readonly number[]) =>
  values.length === 0 ? 0 : values.reduce((total, value) => total + value, 0) / values.length

export function journalStats(journal: readonly Trade[]): JournalStats {
  const closed = journal.filter((trade) => trade.closedAt !== undefined && trade.exitReason !== 'reset')
  const wins = closed.filter((trade) => trade.pnl > 0)
  const losses = closed.filter((trade) => trade.pnl < 0)
  const held = (trades: Trade[]) => average(trades.map((trade) => (trade.closedAt as number) - trade.openedAt))
  const averageWin = average(wins.map((trade) => trade.pnl))
  const averageLoss = average(losses.map((trade) => trade.pnl))

  const observations: string[] = []
  const of = (count: number) => `${count} of ${closed.length} trades`
  const widened = closed.filter((trade) => widenedStops(trade) > 0).length
  if (widened > 0) observations.push(`You moved the stop further away in ${of(widened)}.`)
  const unprotected = closed.filter((trade) => trade.stops.every((move) => move.price === null)).length
  if (unprotected > 0) observations.push(`${of(unprotected)} had no stop loss.`)
  const unexplained = closed.filter((trade) => !trade.reason).length
  if (unexplained > 0) observations.push(`${of(unexplained)} have no reason written down.`)
  if (wins.length >= 2 && losses.length >= 2) {
    if (-averageLoss > averageWin) observations.push('Your average loss is bigger than your average win.')
    if (held(losses) > held(wins) * 1.5) observations.push('You hold losing trades longer than winning ones.')
  }

  return {
    trades: closed.length,
    wins: wins.length,
    winRate: closed.length === 0 ? 0 : (wins.length / closed.length) * 100,
    pnl: closed.reduce((total, trade) => total + trade.pnl, 0),
    averageWin,
    averageLoss,
    observations,
  }
}
