/** What the assistant can do with the paper account: the same as a person. */
import { forgetPrice, isFollowed, liveDesk, marketsOf, onPrice, priceStore, type Desk } from '../trading/account'
import { summarise } from '../trading/engine'
import { practices, type Practice } from '../trading/practice'
import { journalStats, widenedStops, MAX_REASON } from '../trading/journal'
import { journalStore } from '../trading/journalStore'
import { paperStore } from '../trading/store'
import { subscribeLive } from './liveStream'
import { normaliseSymbol } from './watchlistStore'

type Args = Record<string, unknown>

/** Enough history to answer with, without flooding the assistant. */
const RECENT = 30

function oneOf<T extends string>(value: unknown, options: readonly T[], name: string): T {
  const match = options.find((option) => option === value)
  if (match === undefined) throw new Error(`${name} must be one of ${options.join(', ')}`)
  return match
}

function symbolOf(value: unknown): string {
  const symbol = typeof value === 'string' ? normaliseSymbol(value) : null
  if (!symbol) throw new Error(`"${String(value)}" is not a symbol such as BTCUSDT`)
  return symbol
}

function number(value: unknown, name: string): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${name} must be a number`)
  return value
}

/** `null` removes a take profit or stop loss. */
const level = (value: unknown, name: string): number | null | undefined => (value === null ? null : number(value, name))

function levels(args: Args): { takeProfit?: number | null; stopLoss?: number | null } {
  const takeProfit = level(args.take_profit, 'take_profit')
  const stopLoss = level(args.stop_loss, 'stop_loss')
  return { ...(takeProfit === undefined ? {} : { takeProfit }), ...(stopLoss === undefined ? {} : { stopLoss }) }
}

function done(desk: Desk, error: string | null): unknown {
  if (error) throw new Error(error)
  return describePaper(desk)
}

export function describePaper(desk: Desk = liveDesk): unknown {
  const account = desk.store.get()
  const prices = desk.priceStore.get()
  return {
    simulated: true,
    ...(desk === liveDesk ? {} : { practice: 'on the replayed bars' }),
    // False: the browser refused the write, so a reload loses the change.
    saved: desk.store.isSaved(),
    ...summarise(account, prices),
    leverage: account.leverage,
    commission: account.commission,
    positions: account.positions.map((position) => ({ ...position, lastPrice: prices[position.symbol] })),
    orders: account.orders,
    recentTrades: account.fills.slice(0, RECENT),
  }
}

/**
 * How long to wait for a market's first live tick: well inside the server's
 * deadline for a trade, so none goes through after the assistant gave up.
 */
const PRICE_WAIT_MS = 8000

/** The next price on a market's live feed; a stored one could be a minute old. */
function livePrice(symbol: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let stop: (() => void) | null = null
    const fail = () => {
      stop?.()
      reject(new Error(`No live price for ${symbol}`))
    }
    const timer = setTimeout(fail, PRICE_WAIT_MS)
    stop = subscribeLive(symbol, '1m', {
      onCandle(candle) {
        clearTimeout(timer)
        onPrice(symbol, candle.close)
        stop?.()
        resolve()
      },
      onResync: () => {},
      onStatus: () => {},
    })
    if (!stop) {
      clearTimeout(timer)
      fail()
    }
  })
}

/**
 * Runs an action on a market, first fetching a price where none is followed. A
 * price fetched only for this is dropped again unless the account now holds the
 * market, which keeps its feed open.
 */
function priced(symbol: string, action: () => unknown): unknown {
  if (priceStore.get()[symbol] !== undefined) return action()
  return livePrice(symbol).then(() => {
    try {
      return action()
    } finally {
      if (!isFollowed(symbol) && !marketsOf(paperStore.get()).includes(symbol)) forgetPrice(symbol)
    }
  })
}

/** A practice account trades only the market being replayed. */
function marketOf(args: Args, practice?: Practice): string {
  if (practice && args.symbol === undefined) return practice.symbol
  const symbol = symbolOf(args.symbol)
  if (practice && symbol !== practice.symbol) throw new Error(`This replay trades ${practice.symbol}, not ${symbol}`)
  return symbol
}

export function paperOrder(args: Args, practice?: Practice): unknown {
  const desk = practice?.desk ?? liveDesk
  const { cancel, modify, submitOrder } = desk
  // A practice account always has the price of the bar on screen.
  const atPrice = practice ? (_symbol: string, action: () => unknown) => action() : priced
  const action = oneOf(args.action, ['place', 'cancel', 'modify'], 'action')
  const id = String(args.id)
  if (action === 'cancel') return done(desk, cancel(id))
  const qty = number(args.qty, 'qty')
  const price = number(args.price, 'price')
  if (action === 'modify') {
    const changes = { ...levels(args), ...(qty === undefined ? {} : { qty }), ...(price === undefined ? {} : { price }) }
    const change = () => done(desk, modify(id, changes))
    // Without a price, a stop could be moved to where it fills at once.
    const order = desk.store.get().orders.find((candidate) => candidate.id === id)
    return order ? atPrice(order.symbol, change) : change()
  }
  const symbol = marketOf(args, practice)
  const side = oneOf(args.side, ['buy', 'sell'], 'side')
  const type = oneOf(args.type ?? 'market', ['market', 'limit', 'stop'], 'type')
  if (qty === undefined) throw new Error('qty is required')
  const { takeProfit, stopLoss } = levels(args)
  const reason = typeof args.reason === 'string' ? args.reason.trim().slice(0, MAX_REASON) : ''
  const place = () =>
    done(
      desk,
      submitOrder({
        symbol,
        side,
        type,
        qty,
        ...(type === 'market' || price === undefined ? {} : { price }),
        ...(typeof takeProfit === 'number' ? { takeProfit } : {}),
        ...(typeof stopLoss === 'number' ? { stopLoss } : {}),
        ...(reason ? { note: reason } : {}),
      }),
    )
  return atPrice(symbol, place)
}

export function paperPosition(args: Args, practice?: Practice): unknown {
  const desk = practice?.desk ?? liveDesk
  const { close, reverse, protect } = desk
  const action = oneOf(args.action, ['close', 'reverse', 'protect'], 'action')
  const symbol = marketOf(args, practice)
  const openedAt = () => desk.store.get().positions.find((position) => position.symbol === symbol)?.openedAt
  const asked = openedAt()
  if (asked === undefined) throw new Error(`No position in ${symbol}`)
  const run = () => {
    // Another tab can replace the position while a price is on its way.
    if (openedAt() !== asked) throw new Error(`The ${symbol} position changed; read the account again`)
    return done(desk, action === 'close' ? close(symbol) : action === 'reverse' ? reverse(symbol) : protect(symbol, levels(args)))
  }
  return practice ? run() : priced(symbol, run)
}

export function paperAccount(args: Args): unknown {
  const action = oneOf(args.action, ['settings', 'reset'], 'action')
  const startingBalance = number(args.starting_balance, 'starting_balance')
  const leverage = number(args.leverage, 'leverage')
  const commission = number(args.commission, 'commission')
  const settings = {
    ...(startingBalance === undefined ? {} : { startingBalance }),
    ...(leverage === undefined ? {} : { leverage }),
    ...(commission === undefined ? {} : { commission }),
  }
  if (action === 'settings' && startingBalance !== undefined) throw new Error('A new starting_balance needs a reset')
  return done(liveDesk, action === 'reset' ? liveDesk.reset(settings) : liveDesk.configure(settings))
}

/** The practice account of a replaying chart. */
export function practiceOf(paneId: string | undefined): Practice {
  const practice = paneId === undefined ? undefined : practices.get(paneId)
  if (!practice) throw new Error('No replay is running on this chart; start one with the replay tool first')
  return practice
}

/** The journal as the assistant reads it: everything but the pictures. */
export function describeJournal(args: Args = {}): unknown {
  const trades = journalStore.get()
  const offset = Math.max(0, Math.floor(number(args.offset, 'offset') ?? 0))
  return {
    summary: journalStats(trades),
    total: trades.length,
    offset,
    trades: trades.slice(offset, offset + RECENT).map(({ image: _image, ...trade }) => ({ ...trade, stopWidened: widenedStops(trade) })),
  }
}

export function journalNote(args: Args): unknown {
  const id = String(args.id)
  if (!journalStore.get().some((trade) => trade.id === id)) throw new Error('No journal entry has that id')
  if (typeof args.reason !== 'string') throw new Error('reason must be text')
  journalStore.note(id, args.reason)
  return { ok: true }
}
