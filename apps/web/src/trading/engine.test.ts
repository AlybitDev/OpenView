import { describe, expect, it } from 'vitest'
import {
  cancelOrder,
  closePosition,
  MAX_ORDERS,
  modifyOrder,
  newAccount,
  placeOrder,
  reversePosition,
  setBrackets,
  summarise,
  tick,
  type OrderRequest,
  type PaperState,
} from './engine.ts'

const prices = { BTCUSDT: 100 }
let count = 0
const place = (state: PaperState, order: Partial<OrderRequest>, at: Record<string, number> = prices) =>
  placeOrder(state, { symbol: 'BTCUSDT', side: 'buy', type: 'market', qty: 10, ...order }, at, 1, `o${++count}`)

describe('market orders and the net position', () => {
  it('averages adds, realises reductions and reverses', () => {
    let { state } = place(newAccount(), {})
    state = place(state, {}, { BTCUSDT: 120 }).state
    expect(state.positions[0]).toMatchObject({ qty: 20, avgPrice: 110 })

    state = place(state, { side: 'sell', qty: 5 }, { BTCUSDT: 130 }).state
    expect(state.positions[0]).toMatchObject({ qty: 15, avgPrice: 110 })
    expect(state.balance).toBe(100_100)

    state = place(state, { side: 'sell', qty: 25 }, { BTCUSDT: 100 }).state
    expect(state.positions[0]).toMatchObject({ qty: -10, avgPrice: 100 })
    expect(state.balance).toBe(99_950)
    expect(summarise(state, { BTCUSDT: 90 })).toMatchObject({ unrealized: 100, equity: 100_050, realized: -50 })
  })

  it('closes exactly despite decimal quantities, and charges commission', () => {
    let state = newAccount(1000, 1, 1)
    state = place(state, { qty: 0.1 }).state
    state = place(state, { qty: 0.2 }).state
    state = place(state, { side: 'sell', qty: 0.3 }).state
    expect(state.positions).toEqual([])
    expect(state.balance).toBeCloseTo(1000 - 0.6, 10)
  })

  it('refuses what the account cannot carry, unless it reduces', () => {
    expect(place(newAccount(999), {}).error).toMatch('Not enough funds')
    expect(place(newAccount(1000), {}).error).toBeUndefined()
    expect(place(newAccount(100, 10), {}).error).toBeUndefined()
    const full = place(newAccount(1000), {}).state
    expect(place(full, { qty: 1 }).error).toMatch('Not enough funds')
    expect(place(full, { side: 'sell' }).error).toBeUndefined()
    // A reversal uses the margin the old position frees.
    expect(place(full, { side: 'sell', qty: 20 }).error).toBeUndefined()
    expect(place(full, { side: 'sell', qty: 21 }).error).toMatch('Not enough funds')
  })

  it('rejects nonsense', () => {
    for (const bad of [{ qty: 0 }, { qty: Number.NaN }, { type: 'limit' as const }, { symbol: 'NOPE' }]) {
      expect(place(newAccount(), bad).error).toBeDefined()
    }
  })
})

describe('working orders', () => {
  it('fills a limit at its price once reached, and a marketable one at once', () => {
    let { state } = place(newAccount(), { type: 'limit', price: 90 })
    expect(state.orders).toHaveLength(1)
    expect(tick(state, 'BTCUSDT', 95, 2)).toBe(state)
    state = tick(state, 'BTCUSDT', 88, 3)
    expect(state.positions[0]).toMatchObject({ qty: 10, avgPrice: 90 })
    expect(state.done[0]).toMatchObject({ status: 'filled', fillPrice: 90 })
    expect(place(newAccount(), { type: 'limit', price: 105 }).state.positions[0]?.avgPrice).toBe(100)
  })

  it('fills a stop at the traded price, and refuses one already passed', () => {
    const { state } = place(newAccount(), { type: 'stop', price: 110 })
    expect(tick(state, 'BTCUSDT', 113, 2).positions[0]?.avgPrice).toBe(113)
    expect(place(newAccount(), { type: 'stop', price: 90 }).error).toMatch('above the market')
    expect(place(newAccount(), { side: 'sell', type: 'stop', price: 110 }).error).toMatch('below')
  })

  it('cancels, modifies, and rejects at fill time when funds are gone', () => {
    let { state } = place(newAccount(1000), { type: 'limit', price: 90 })
    const id = state.orders[0]?.id ?? ''
    // Moved through the market, it fills at the market rather than at its limit.
    expect(modifyOrder(state, id, { price: 101 }, prices, 2).state.done[0]?.fillPrice).toBe(100)
    expect(cancelOrder(state, id, 2).done[0]?.status).toBe('cancelled')
    expect(modifyOrder(state, id, { qty: 100 }, prices, 2).error).toMatch('Not enough funds')
    expect(modifyOrder(state, id, { price: 95 }, prices, 2).state.orders[0]?.price).toBe(95)
    expect(modifyOrder(state, id, { price: 101 }, prices, 2).state.positions[0]?.qty).toBe(10)
    state = { ...state, balance: 10 }
    expect(tick(state, 'BTCUSDT', 90, 3).done[0]?.status).toBe('rejected')
  })
})

describe('exits', () => {
  it('takes profit at the target and stops out at the traded price', () => {
    const { state } = place(newAccount(), { takeProfit: 120, stopLoss: 90 })
    const won = tick(state, 'BTCUSDT', 125, 2)
    expect([won.positions.length, won.balance, won.fills[0]?.reason]).toEqual([0, 100_200, 'take-profit'])
    const lost = tick(state, 'BTCUSDT', 85, 2)
    expect([lost.positions.length, lost.balance, lost.fills[0]?.reason]).toEqual([0, 99_850, 'stop-loss'])
  })

  it('guards a short the other way round and checks the levels', () => {
    const { state } = place(newAccount(), { side: 'sell', takeProfit: 80, stopLoss: 110 })
    expect(tick(state, 'BTCUSDT', 111, 2).positions).toEqual([])
    expect(place(newAccount(), { takeProfit: 90 }).error).toMatch('above')
    expect(place(newAccount(), { side: 'sell', stopLoss: 90 }).error).toMatch('above')
    expect(setBrackets(state, 'BTCUSDT', { stopLoss: 95 }, prices).error).toBeDefined()
    const removed = setBrackets(state, 'BTCUSDT', { stopLoss: null }, prices).state
    expect(removed.positions).toEqual([expect.objectContaining({ takeProfit: 80 })])
    expect(removed.positions[0]?.stopLoss).toBeUndefined()
    expect(setBrackets(state, 'BTCUSDT', { stopLoss: 110 }, prices).state).toBe(state)
  })

  it('closes and reverses on request', () => {
    const { state } = place(newAccount(), {})
    expect(closePosition(state, 'BTCUSDT', 110, 2, 'c').balance).toBe(100_100)
    expect(reversePosition(state, 'BTCUSDT', prices, 2, 'r').state.positions[0]?.qty).toBe(-10)
  })

  it('closes everything on a margin call, but never an unleveraged long', () => {
    const leveraged = place(newAccount(100, 10), {}).state
    const called = tick(leveraged, 'BTCUSDT', 92, 2)
    expect([called.positions.length, called.fills[0]?.reason]).toEqual([0, 'margin-call'])
    const spot = place(newAccount(1000), {}).state
    expect(tick(spot, 'BTCUSDT', 1, 2)).toBe(spot)
  })
})

describe('review regressions', () => {
  it('counts an existing position once when reserving margin', () => {
    let { state } = place(newAccount(1100), {})
    state = place(state, { side: 'sell', type: 'limit', price: 110 }).state
    expect(place(state, { qty: 1 }).error).toBeUndefined()
    expect(place(state, { qty: 2 }).error).toMatch('Not enough funds')
  })

  it('checks brackets against the side the position is left on', () => {
    const { state } = place(newAccount(), {})
    expect(place(state, { side: 'sell', qty: 5, takeProfit: 90 }).error).toMatch('above')
    expect(place(state, { side: 'sell', qty: 5, takeProfit: 110 }).state.positions[0]?.takeProfit).toBe(110)
    expect(place(state, { side: 'sell', takeProfit: 90 }).error).toMatch('nothing to protect')
    // A resting order whose brackets stop fitting does not install them.
    let resting = place(newAccount(), { side: 'sell', type: 'limit', price: 110, takeProfit: 90 }).state
    resting = place(resting, { qty: 20 }).state
    expect(tick(resting, 'BTCUSDT', 110, 2).positions[0]).toMatchObject({ qty: 10 })
    expect(tick(resting, 'BTCUSDT', 110, 2).positions[0]?.takeProfit).toBeUndefined()
  })

  it('stops out a position opened past its stop by a gap', () => {
    const { state } = place(newAccount(), { type: 'limit', price: 90, stopLoss: 85 })
    const gapped = tick(state, 'BTCUSDT', 80, 2)
    expect(gapped.positions).toEqual([])
    expect(gapped.fills[0]).toMatchObject({ reason: 'stop-loss', price: 80 })
  })

  it('applies the order limit only to orders that wait', () => {
    let state = newAccount(1e9)
    for (let i = 0; i < MAX_ORDERS; i += 1) state = place(state, { type: 'limit', price: 50 }).state
    expect(place(state, { type: 'limit', price: 50 }).error).toMatch('At most')
    expect(place(state, {}).error).toBeUndefined()
  })

  it('waits for every price before calling margin', () => {
    let state = newAccount(200, 10)
    const both = { A: 100, B: 100 }
    for (const symbol of ['A', 'B']) state = place(state, { symbol }, both).state
    expect(tick(state, 'A', 1, 2)).toBe(state)
    expect(tick(state, 'A', 91, 2, { B: 91 }).positions).toEqual([])
  })
})
