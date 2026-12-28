/**
 * Paper trading: simulated orders, positions and cash. Pure functions of a
 * state and a price, so the screen, the assistant and the tests share one set
 * of rules. No order ever leaves the machine.
 *
 * A market has one net position. An order against it reduces, closes or
 * reverses it. Take profit and stop loss belong to the position.
 */

export type Side = 'buy' | 'sell'
export type OrderType = 'market' | 'limit' | 'stop'
export type FillReason = OrderType | 'take-profit' | 'stop-loss' | 'close' | 'margin-call'

export interface Brackets {
  takeProfit?: number
  stopLoss?: number
}

export interface OrderRequest extends Brackets {
  symbol: string
  side: Side
  type: OrderType
  qty: number
  /** The limit or stop price; market orders have none. */
  price?: number
}

export interface Order extends OrderRequest {
  id: string
  createdAt: number
}

export interface DoneOrder extends Order {
  status: 'filled' | 'cancelled' | 'rejected'
  doneAt: number
  fillPrice?: number
}

export interface Position extends Brackets {
  symbol: string
  /** Positive is long, negative is short. */
  qty: number
  avgPrice: number
  openedAt: number
}

export interface Fill {
  id: string
  symbol: string
  side: Side
  qty: number
  price: number
  time: number
  reason: FillReason
  /** Profit or loss this fill realised, after commission. */
  pnl: number
  commission: number
  balance: number
}

export interface PaperState {
  startingBalance: number
  balance: number
  leverage: number
  /** Charged on each fill, in percent of its value. */
  commission: number
  orders: Order[]
  positions: Position[]
  done: DoneOrder[]
  fills: Fill[]
}

export interface Summary {
  balance: number
  equity: number
  unrealized: number
  realized: number
  usedMargin: number
  orderMargin: number
  available: number
}

export type Prices = Readonly<Record<string, number>>

export const DEFAULT_BALANCE = 100_000
export const MAX_LEVERAGE = 125
export const MAX_ORDERS = 200
const MAX_RECORDS = 500
/** Equity below this share of the margin in use closes everything. */
const MARGIN_CALL = 0.5

export function newAccount(startingBalance = DEFAULT_BALANCE, leverage = 1, commission = 0): PaperState {
  return { startingBalance, balance: startingBalance, leverage, commission, orders: [], positions: [], done: [], fills: [] }
}

const direction = (side: Side): 1 | -1 => (side === 'buy' ? 1 : -1)
export const opposite = (side: Side): Side => (side === 'buy' ? 'sell' : 'buy')
/** Drops the dust that adding decimal quantities leaves behind. */
const tidy = (value: number) => Math.round(value * 1e8) / 1e8

const positive = (value: number | undefined): value is number =>
  value !== undefined && Number.isFinite(value) && value > 0

export function unrealized(position: Position, price: number): number {
  return (price - position.avgPrice) * position.qty
}

/** The part of an order that would add exposure rather than take it off. */
function openingQty(state: PaperState, symbol: string, side: Side, qty: number): number {
  const held = state.positions.find((position) => position.symbol === symbol)?.qty ?? 0
  const against = held * direction(side) < 0 ? Math.abs(held) : 0
  return Math.max(0, tidy(qty - against))
}

export function summarise(state: PaperState, prices: Prices): Summary {
  let open = 0
  let usedMargin = 0
  for (const position of state.positions) {
    const price = prices[position.symbol] ?? position.avgPrice
    open += unrealized(position, price)
    usedMargin += (Math.abs(position.qty) * price) / state.leverage
  }
  let orderMargin = 0
  for (const order of state.orders) {
    orderMargin += (openingQty(state, order.symbol, order.side, order.qty) * (order.price ?? 0)) / state.leverage
  }
  const equity = state.balance + open
  return {
    balance: state.balance,
    equity,
    unrealized: open,
    realized: state.balance - state.startingBalance,
    usedMargin,
    orderMargin,
    available: equity - usedMargin - orderMargin,
  }
}

/** Why a take profit or stop loss cannot guard an entry at `price`, if it cannot. */
export function bracketError(side: Side, price: number, { takeProfit, stopLoss }: Brackets): string | null {
  const way = direction(side)
  if (takeProfit !== undefined && !(positive(takeProfit) && (takeProfit - price) * way > 0)) {
    return `Take profit must be ${way > 0 ? 'above' : 'below'} ${price}`
  }
  if (stopLoss !== undefined && !(positive(stopLoss) && (price - stopLoss) * way > 0)) {
    return `Stop loss must be ${way > 0 ? 'below' : 'above'} ${price}`
  }
  return null
}

const marginError = (state: PaperState, order: OrderRequest, price: number, prices: Prices): string | null => {
  const opening = openingQty(state, order.symbol, order.side, order.qty)
  if (opening === 0) return null
  const fee = (order.qty * price * state.commission) / 100
  const needed = (opening * price) / state.leverage + fee
  // Closing the old position first frees its margin for a reversal.
  const rest = { ...state, positions: state.positions.filter((p) => p.symbol !== order.symbol) }
  const held = state.positions.find((p) => p.symbol === order.symbol)
  const freed = held && held.qty * direction(order.side) < 0 ? unrealized(held, price) : 0
  const own = held && held.qty * direction(order.side) > 0 ? held : undefined
  const available =
    summarise(rest, prices).available +
    freed -
    (own ? (Math.abs(own.qty) * price) / state.leverage - unrealized(own, price) : 0)
  return needed > available + 1e-6 ? `Not enough funds: ${needed.toFixed(2)} needed` : null
}

function record(state: PaperState, order: Order, status: DoneOrder['status'], time: number, fillPrice?: number): PaperState {
  const entry: DoneOrder = { ...order, status, doneAt: time, ...(fillPrice === undefined ? {} : { fillPrice }) }
  return { ...state, done: [entry, ...state.done].slice(0, MAX_RECORDS) }
}

/** Moves the position and the cash. The caller has checked the margin. */
function fill(
  state: PaperState,
  trade: { id: string; symbol: string; side: Side; qty: number; price: number; time: number; reason: FillReason } & Brackets,
): PaperState {
  const { symbol, side, qty, price, time } = trade
  const held = state.positions.find((position) => position.symbol === symbol)
  const before = held?.qty ?? 0
  const change = qty * direction(side)
  const after = tidy(before + change)

  const closing = before * change < 0 ? Math.min(Math.abs(before), qty) : 0
  const commission = (qty * price * state.commission) / 100
  const pnl = (held ? (price - held.avgPrice) * Math.sign(before) * closing : 0) - commission

  let position: Position | null = null
  if (after !== 0) {
    const flipped = before !== 0 && Math.sign(after) !== Math.sign(before)
    const added = before === 0 || before * change > 0
    const avgPrice = flipped || !held
      ? price
      : added
        ? (held.avgPrice * Math.abs(before) + price * qty) / Math.abs(after)
        : held.avgPrice
    // A new or reversed position takes the order's brackets; otherwise an
    // order may only replace the ones it names.
    const kept = held && !flipped ? held : undefined
    const takeProfit = trade.takeProfit ?? kept?.takeProfit
    const stopLoss = trade.stopLoss ?? kept?.stopLoss
    position = {
      symbol,
      qty: after,
      avgPrice,
      openedAt: kept?.openedAt ?? time,
      ...(takeProfit === undefined ? {} : { takeProfit }),
      ...(stopLoss === undefined ? {} : { stopLoss }),
    }
  }

  const balance = state.balance + pnl
  const entry: Fill = { id: trade.id, symbol, side, qty, price, time, reason: trade.reason, pnl, commission, balance }
  const others = state.positions.filter((p) => p.symbol !== symbol)
  return {
    ...state,
    balance,
    positions: position
      ? held
        ? state.positions.map((p) => (p.symbol === symbol ? (position as Position) : p))
        : [...others, position]
      : others,
    fills: [entry, ...state.fills].slice(0, MAX_RECORDS),
  }
}

export interface Result {
  state: PaperState
  error?: string
}

/**
 * Takes an order at the current market price. A market order, or a limit that
 * is already marketable, fills at once; the rest wait.
 */
export function placeOrder(
  state: PaperState,
  request: OrderRequest,
  prices: Prices,
  now: number,
  id: string,
): Result {
  const market = prices[request.symbol]
  const fail = (error: string): Result => ({ state, error })
  if (!positive(market)) return fail(`No price for ${request.symbol} yet`)
  if (!positive(request.qty) || tidy(request.qty) <= 0) return fail('Quantity must be above zero')
  if (request.type !== 'market' && !positive(request.price)) return fail('Price must be above zero')
  if (state.orders.length >= MAX_ORDERS) return fail(`At most ${MAX_ORDERS} working orders`)

  const way = direction(request.side)
  const price = request.price ?? market
  if (request.type === 'stop' && (price - market) * way <= 0) {
    return fail(`A ${request.side} stop must be ${way > 0 ? 'above' : 'below'} the market`)
  }
  const marketable = request.type === 'market' || (request.type === 'limit' && (price - market) * way >= 0)
  const entry = marketable ? market : price
  const invalid = bracketError(request.side, entry, request) ?? marginError(state, request, entry, prices)
  if (invalid) return fail(invalid)

  const { price: _asked, ...rest } = request
  const order: Order = {
    ...rest,
    qty: tidy(request.qty),
    ...(request.type === 'market' ? {} : { price }),
    id,
    createdAt: now,
  }
  if (!marketable) return { state: { ...state, orders: [...state.orders, order] } }
  const filled = fill(state, { ...order, price: market, time: now, reason: order.type })
  return { state: record(filled, order, 'filled', now, market) }
}

export function cancelOrder(state: PaperState, id: string, now: number): PaperState {
  const order = state.orders.find((candidate) => candidate.id === id)
  if (!order) return state
  return record({ ...state, orders: state.orders.filter((o) => o !== order) }, order, 'cancelled', now)
}

/** Changes a working order, or leaves it untouched with the reason why not. */
export function modifyOrder(
  state: PaperState,
  id: string,
  change: { price?: number; qty?: number; takeProfit?: number | null; stopLoss?: number | null },
  prices: Prices,
  now: number,
): Result {
  const order = state.orders.find((candidate) => candidate.id === id)
  if (!order) return { state, error: 'That order is no longer working' }
  const next: Order = { ...order }
  if (change.price !== undefined) next.price = change.price
  if (change.qty !== undefined) next.qty = tidy(change.qty)
  for (const key of ['takeProfit', 'stopLoss'] as const) {
    const value = change[key]
    if (value === null) delete next[key]
    else if (value !== undefined) next[key] = value
  }
  const market = prices[next.symbol]
  if (!positive(next.price) || !positive(next.qty)) return { state, error: 'Price and quantity must be above zero' }
  const way = direction(next.side)
  if (next.type === 'stop' && positive(market) && (next.price - market) * way <= 0) {
    return { state, error: `A ${next.side} stop must be ${way > 0 ? 'above' : 'below'} the market` }
  }
  const without = { ...state, orders: state.orders.filter((o) => o !== order) }
  // A limit moved through the market fills now, at the market.
  const marketable = next.type === 'limit' && positive(market) && (next.price - market) * way >= 0
  const entry = marketable ? (market as number) : next.price
  const invalid = bracketError(next.side, entry, next) ?? marginError(without, next, entry, prices)
  if (invalid) return { state, error: invalid }
  if (!marketable) return { state: { ...state, orders: state.orders.map((o) => (o === order ? next : o)) } }
  const filled = fill(without, { ...next, price: entry, time: now, reason: next.type })
  return { state: record(filled, next, 'filled', now, entry) }
}

/** Sets or, with `null`, removes a position's take profit and stop loss. */
export function setBrackets(
  state: PaperState,
  symbol: string,
  change: { takeProfit?: number | null; stopLoss?: number | null },
  prices: Prices,
): Result {
  const position = state.positions.find((candidate) => candidate.symbol === symbol)
  if (!position) return { state, error: `No position in ${symbol}` }
  const price = prices[symbol]
  if (!positive(price)) return { state, error: `No price for ${symbol} yet` }
  const next: Position = { ...position }
  const asked: Brackets = {}
  for (const key of ['takeProfit', 'stopLoss'] as const) {
    const value = change[key]
    if (value === null) delete next[key]
    else if (value !== undefined) next[key] = asked[key] = value
  }
  const invalid = bracketError(position.qty > 0 ? 'buy' : 'sell', price, asked)
  if (invalid) return { state, error: invalid }
  return { state: { ...state, positions: state.positions.map((p) => (p === position ? next : p)) } }
}

export function closePosition(
  state: PaperState,
  symbol: string,
  price: number,
  now: number,
  id: string,
  reason: FillReason = 'close',
): PaperState {
  const position = state.positions.find((candidate) => candidate.symbol === symbol)
  if (!position || !positive(price)) return state
  const side: Side = position.qty > 0 ? 'sell' : 'buy'
  return fill(state, { id, symbol, side, qty: Math.abs(position.qty), price, time: now, reason })
}

/** Turns a long into a short of the same size, and back. */
export function reversePosition(state: PaperState, symbol: string, prices: Prices, now: number, id: string): Result {
  const position = state.positions.find((candidate) => candidate.symbol === symbol)
  if (!position) return { state, error: `No position in ${symbol}` }
  const side: Side = position.qty > 0 ? 'sell' : 'buy'
  return placeOrder(state, { symbol, side, type: 'market', qty: Math.abs(position.qty) * 2 }, prices, now, id)
}

/**
 * Applies a traded price: stops and targets first, then working orders, oldest
 * first, then a margin call if the account can no longer carry its positions.
 * Returns the same object when nothing happened.
 */
export function tick(state: PaperState, symbol: string, price: number, now: number, prices: Prices = {}): PaperState {
  if (!positive(price)) return state
  let next = state
  const known = { ...prices, [symbol]: price }

  const position = next.positions.find((candidate) => candidate.symbol === symbol)
  if (position) {
    const way = Math.sign(position.qty)
    const { stopLoss, takeProfit } = position
    const id = `${symbol}-${now}-exit`
    // A stop fills at the traded price, which may have gapped past it.
    if (stopLoss !== undefined && (price - stopLoss) * way <= 0) {
      next = closePosition(next, symbol, price, now, id, 'stop-loss')
    } else if (takeProfit !== undefined && (price - takeProfit) * way >= 0) {
      next = closePosition(next, symbol, takeProfit, now, id, 'take-profit')
    }
  }

  for (const order of next.orders) {
    if (order.symbol !== symbol || order.price === undefined) continue
    const way = direction(order.side)
    const reached = order.type === 'limit' ? (order.price - price) * way >= 0 : (price - order.price) * way >= 0
    if (!reached) continue
    const at = order.type === 'limit' ? order.price : price
    next = { ...next, orders: next.orders.filter((o) => o.id !== order.id) }
    if (marginError(next, order, at, { ...known, [symbol]: at })) {
      next = record(next, order, 'rejected', now)
      continue
    }
    next = record(fill(next, { ...order, price: at, time: now, reason: order.type }), order, 'filled', now, at)
  }

  if (next.positions.length > 0) {
    const { equity, usedMargin } = summarise(next, known)
    if (equity < usedMargin * MARGIN_CALL) {
      for (const open of next.positions) {
        const at = known[open.symbol] ?? open.avgPrice
        next = closePosition(next, open.symbol, at, now, `${open.symbol}-${now}-call`, 'margin-call')
      }
      for (const order of next.orders) next = cancelOrder(next, order.id, now)
    }
  }
  return next
}
