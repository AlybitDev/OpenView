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
  /** When the journal first saw it; a replayed trade's own times are long past. */
  savedAt?: number
  /** What it takes to go on once the account has dropped the trade's first fills. */
  tally?: { last: string; inQty: number; outQty: number }
}

export const MAX_REASON = 500
const tidy = (value: number) => Math.round(value * 1e8) / 1e8
const signed = (fill: Fill) => (fill.side === 'buy' ? fill.qty : -fill.qty)
const fillKey = (fill: Fill) => `${fill.id}:${fill.time}`

type Segment = Pick<Trade, 'side' | 'openedAt' | 'entry' | 'qty' | 'closedAt' | 'exit' | 'pnl' | 'exitReason' | 'symbol'> & {
  firstFill: string
  tally: NonNullable<Trade['tally']>
  /** What the opening order set, for a trade that is over before it is seen. */
  stopLoss?: number
  takeProfit?: number
  note?: string
}

/**
 * Parts one market's fills, oldest first, into trades. `held` is the position
 * before the first of them, and `carried` the trade that position belongs to;
 * without it, the fills that only finish an unknown trade are passed over.
 */
function segments(fills: readonly Fill[], held: number, carried: Segment | null): Segment[] {
  const result: Segment[] = []
  let open = carried
  const start = (fill: Fill, qty: number, pnl: number): Segment => ({
    firstFill: fillKey(fill),
    symbol: fill.symbol,
    side: fill.side === 'buy' ? 'long' : 'short',
    openedAt: fill.time,
    entry: fill.price,
    qty,
    pnl,
    tally: { last: fillKey(fill), inQty: qty, outQty: 0 },
    ...(fill.stopLoss === undefined ? {} : { stopLoss: fill.stopLoss }),
    ...(fill.takeProfit === undefined ? {} : { takeProfit: fill.takeProfit }),
    ...(fill.note === undefined ? {} : { note: fill.note }),
  })
  for (const fill of fills) {
    const change = signed(fill)
    const before = held
    held = tidy(held + change)
    const flipped = before !== 0 && held !== 0 && Math.sign(held) !== Math.sign(before)
    if (!open) {
      if (before === 0) open = start(fill, fill.qty, fill.pnl)
      else if (flipped) open = start(fill, Math.abs(held), 0)
      continue
    }
    const { tally } = open
    tally.last = fillKey(fill)
    open.pnl += fill.pnl
    if (before * change > 0) {
      open.entry = (open.entry * tally.inQty + fill.price * fill.qty) / (tally.inQty + fill.qty)
      tally.inQty += fill.qty
      open.qty = Math.max(open.qty, Math.abs(held))
      continue
    }
    const closing = Math.min(Math.abs(before), fill.qty)
    open.exit = ((open.exit ?? 0) * tally.outQty + fill.price * closing) / (tally.outQty + closing)
    tally.outQty += closing
    if (held === 0 || flipped) {
      open.closedAt = fill.time
      open.exitReason = fill.reason
      result.push(open)
      // A reversal's remainder is a new trade; its cost went with the close.
      open = flipped ? start(fill, Math.abs(held), 0) : null
    }
  }
  if (open) result.push(open)
  return result
}

/**
 * One market's trades. The account keeps only its newest fills, so the position
 * before them is worked back from the position now.
 */
function marketTrades(fills: readonly Fill[], position: number, open: Trade | undefined, prefix: string): Segment[] {
  const before = (list: readonly Fill[]) => tidy(list.reduce((held, fill) => held - signed(fill), position))
  const firstFill = open?.id.slice(prefix.length)
  if (open?.tally && firstFill !== undefined && !fills.some((fill) => fillKey(fill) === firstFill)) {
    const { last } = open.tally
    const newer = fills.slice(fills.findIndex((fill) => fillKey(fill) === last) + 1)
    const held = before(newer)
    // An account that was reset holds nothing from before its first fill.
    if (Math.sign(held) === (open.side === 'long' ? 1 : -1)) {
      const { symbol, side, openedAt, entry, qty, pnl, exit } = open
      return segments(newer, held, {
        firstFill,
        symbol,
        side,
        openedAt,
        entry,
        qty,
        pnl,
        ...(exit === undefined ? {} : { exit }),
        tally: { ...open.tally },
      })
    }
  }
  return segments(fills, before(fills), null)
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

  for (const symbol of new Set([...bySymbol.keys(), ...account.positions.map((held) => held.symbol)])) {
    const position = account.positions.find((candidate) => candidate.symbol === symbol)
    const marketPrefix = `${prefix}${symbol}:`
    const open = journal.find((trade) => trade.id.startsWith(marketPrefix) && trade.closedAt === undefined)
    for (const segment of marketTrades(bySymbol.get(symbol) ?? [], position?.qty ?? 0, open, marketPrefix)) {
      const { firstFill, stopLoss, takeProfit, note, ...facts } = segment
      const id = `${marketPrefix}${firstFill}`
      seen.add(id)
      const before = known.get(id)
      const first = (price: number | undefined): LevelMove[] =>
        price === undefined ? [] : [{ time: facts.openedAt, price }]
      const next: Trade = {
        ...(before ?? {
          stops: first(stopLoss),
          targets: first(takeProfit),
          ...(note ? { reason: note.slice(0, MAX_REASON) } : {}),
        }),
        ...facts,
        id,
        mode,
      }
      if (segment.closedAt === undefined && position) {
        next.stops = moved(next.stops, position.stopLoss, now)
        next.targets = moved(next.targets, position.takeProfit, now)
      }
      if (!before) {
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
