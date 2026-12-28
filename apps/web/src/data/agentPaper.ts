/** What the assistant can do with the paper account: the same as a person. */
import { cancel, close, configure, modify, onPrice, priceStore, protect, reset, reverse, submitOrder } from '../trading/account'
import { summarise } from '../trading/engine'
import { paperStore } from '../trading/store'
import { fetchCandles } from './api'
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

function done(error: string | null): unknown {
  if (error) throw new Error(error)
  return describePaper()
}

export function describePaper(): unknown {
  const account = paperStore.get()
  const prices = priceStore.get()
  return {
    simulated: true,
    ...summarise(account, prices),
    leverage: account.leverage,
    commission: account.commission,
    positions: account.positions.map((position) => ({ ...position, lastPrice: prices[position.symbol] })),
    orders: account.orders,
    recentTrades: account.fills.slice(0, RECENT),
  }
}

/** A market that is neither on screen nor held has no live price yet. */
async function ensurePrice(symbol: string): Promise<void> {
  if (priceStore.get()[symbol] !== undefined) return
  const { candles } = await fetchCandles({ symbol, interval: '1m', limit: 1 })
  const last = candles.at(-1)
  if (last) onPrice(symbol, last.close)
}

export function paperOrder(args: Args): unknown {
  const action = oneOf(args.action, ['place', 'cancel', 'modify'], 'action')
  const id = String(args.id)
  if (action === 'cancel') return done(cancel(id))
  const qty = number(args.qty, 'qty')
  const price = number(args.price, 'price')
  if (action === 'modify') {
    return done(modify(id, { ...levels(args), ...(qty === undefined ? {} : { qty }), ...(price === undefined ? {} : { price }) }))
  }
  const symbol = symbolOf(args.symbol)
  const side = oneOf(args.side, ['buy', 'sell'], 'side')
  const type = oneOf(args.type ?? 'market', ['market', 'limit', 'stop'], 'type')
  if (qty === undefined) throw new Error('qty is required')
  const { takeProfit, stopLoss } = levels(args)
  const place = () =>
    done(
      submitOrder({
        symbol,
        side,
        type,
        qty,
        ...(type === 'market' || price === undefined ? {} : { price }),
        ...(typeof takeProfit === 'number' ? { takeProfit } : {}),
        ...(typeof stopLoss === 'number' ? { stopLoss } : {}),
      }),
    )
  return priceStore.get()[symbol] === undefined ? ensurePrice(symbol).then(place) : place()
}

export function paperPosition(args: Args): unknown {
  const action = oneOf(args.action, ['close', 'reverse', 'protect'], 'action')
  const symbol = symbolOf(args.symbol)
  const run = () =>
    done(action === 'close' ? close(symbol) : action === 'reverse' ? reverse(symbol) : protect(symbol, levels(args)))
  return priceStore.get()[symbol] === undefined ? ensurePrice(symbol).then(run) : run()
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
  return done(action === 'reset' ? reset(settings) : configure(settings))
}
