/**
 * A paper account with its prices, and the actions the panels and the assistant
 * take on it. Each action returns why it was refused, or null. The live one is
 * below; bar replay practises on accounts of its own.
 */
import {
  cancelOrder,
  closePosition,
  MAX_LEVERAGE,
  modifyOrder,
  newAccount,
  placeOrder,
  reversePosition,
  setBrackets,
  tick,
  type OrderRequest,
  type PaperState,
  type Prices,
  type Result,
} from './engine.ts'
import { paperStore, type PaperStore } from './store.ts'

/** Each market with a position or order needs a live feed of its own. */
export const MAX_MARKETS = 16

export interface AccountSettings {
  startingBalance?: number
  leverage?: number
  commission?: number
}

const invalidSettings = ({ startingBalance, leverage, commission }: AccountSettings): string | null => {
  if (startingBalance !== undefined && !(startingBalance >= 100 && startingBalance <= 1e9)) {
    return 'Starting balance must be from 100 to 1,000,000,000'
  }
  if (leverage !== undefined && !(leverage >= 1 && leverage <= MAX_LEVERAGE)) {
    return `Leverage must be from 1 to ${MAX_LEVERAGE}`
  }
  if (commission !== undefined && !(commission >= 0 && commission <= 5)) return 'Commission must be from 0 to 5 %'
  return null
}

/** The markets that need watching. */
export function marketsOf(state: PaperState): string[] {
  return [...new Set([...state.positions, ...state.orders].map((entry) => entry.symbol))].sort()
}

const newId = () => `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

/** One paper account: its prices, and the actions taken on it. */
export interface Desk {
  store: PaperStore
  priceStore: { get(): Prices; subscribe(listener: () => void): () => void }
  forgetPrice(symbol: string): void
  follow(symbols: readonly string[]): void
  isFollowed(symbol: string): boolean
  onPrice(symbol: string, price: number): void
  submitOrder(request: OrderRequest): string | null
  cancel(id: string): string | null
  modify(id: string, change: Parameters<typeof modifyOrder>[2]): string | null
  protect(symbol: string, change: Parameters<typeof setBrackets>[2]): string | null
  close(symbol: string): string | null
  reverse(symbol: string): string | null
  configure(settings: AccountSettings): string | null
  reset(settings?: AccountSettings): string | null
}

/** `clock` stamps what happens: the wall clock, or the bar being replayed. */
export function createDesk(store: PaperStore, clock: () => number = Date.now): Desk {
  let prices: Prices = {}
  const listeners = new Set<() => void>()

  const priceStore = {
    get: (): Prices => prices,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }

  function publish(next: Prices): void {
    prices = next
    for (const listener of listeners) listener()
  }

  /** A price that is no longer live must not fill anything. */
  function forgetPrice(symbol: string): void {
    if (prices[symbol] === undefined) return
    const { [symbol]: _stale, ...rest } = prices
    publish(rest)
  }

  let followed: ReadonlySet<string> = new Set()

  const isFollowed = (symbol: string): boolean => followed.has(symbol)

  /** The markets with a live feed; prices of the others would only go stale. */
  function follow(symbols: readonly string[]): void {
    followed = new Set(symbols)
    for (const symbol of Object.keys(prices)) if (!followed.has(symbol)) forgetPrice(symbol)
  }

  /** A live trade price: fills whatever it reaches. */
  function onPrice(symbol: string, price: number): void {
    if (prices[symbol] !== price) publish({ ...prices, [symbol]: price })
    store.update((state) => tick(state, symbol, price, clock(), prices))
  }

  function apply(change: (state: PaperState) => Result): string | null {
    let error: string | null = null
    store.update((state) => {
      const result = change(state)
      error = result.error ?? null
      return result.state
    })
    return error
  }

  function submitOrder(request: OrderRequest): string | null {
    return apply((state) => {
      const markets = marketsOf(state)
      if (!markets.includes(request.symbol) && markets.length >= MAX_MARKETS) {
        return { state, error: `At most ${MAX_MARKETS} markets at once` }
      }
      return placeOrder(state, request, prices, clock(), newId())
    })
  }

  function cancel(id: string): string | null {
    return apply((state) => {
      const next = cancelOrder(state, id, clock())
      return { state: next, ...(next === state ? { error: 'That order is no longer working' } : {}) }
    })
  }

  function modify(id: string, change: Parameters<typeof modifyOrder>[2]): string | null {
    return apply((state) => modifyOrder(state, id, change, prices, clock()))
  }

  function protect(symbol: string, change: Parameters<typeof setBrackets>[2]): string | null {
    return apply((state) => setBrackets(state, symbol, change, prices))
  }

  function close(symbol: string): string | null {
    return apply((state) => {
      const price = prices[symbol]
      if (price === undefined) return { state, error: `No price for ${symbol} yet` }
      const next = closePosition(state, symbol, price, clock(), newId())
      return { state: next, ...(next === state ? { error: `No position in ${symbol}` } : {}) }
    })
  }

  function reverse(symbol: string): string | null {
    return apply((state) => reversePosition(state, symbol, prices, clock(), newId()))
  }

  /** Leverage and commission change in place; a new balance needs a reset. */
  function configure(settings: AccountSettings): string | null {
    const { leverage, commission } = settings
    return apply((state) => {
      const error = invalidSettings(settings)
      if (error) return { state, error }
      return {
        state: { ...state, leverage: leverage ?? state.leverage, commission: commission ?? state.commission },
      }
    })
  }

  /** Starts over: positions, orders and history are gone. */
  function reset(settings: AccountSettings = {}): string | null {
    return apply((state) => {
      const error = invalidSettings(settings)
      if (error) return { state, error }
      return {
        state: newAccount(
          settings.startingBalance ?? state.startingBalance,
          settings.leverage ?? state.leverage,
          settings.commission ?? state.commission,
        ),
      }
    })
  }

  return {
    store,
    priceStore,
    forgetPrice,
    follow,
    isFollowed,
    onPrice,
    submitOrder,
    cancel,
    modify,
    protect,
    close,
    reverse,
    configure,
    reset,
  }
}

export const liveDesk = createDesk(paperStore)

export const {
  priceStore,
  forgetPrice,
  follow,
  isFollowed,
  onPrice,
  submitOrder,
  cancel,
  modify,
  protect,
  close,
  reverse,
  configure,
  reset,
} = liveDesk
