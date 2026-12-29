import { describe, expect, it } from 'vitest'
import { closePosition, newAccount, placeOrder, setBrackets, tick, type PaperState } from './engine.ts'
import { journalStats, recordAccount, widenedStops, type Trade } from './journal.ts'
import { createJournalStore, MAX_TRADES } from './journalStore.ts'
import { parseAccount } from './store.ts'

const prices = { BTCUSDT: 100 }
const buy = (state: PaperState, qty: number, now: number, extra = {}) =>
  placeOrder(state, { symbol: 'BTCUSDT', side: 'buy', type: 'market', qty, ...extra }, prices, now, `o${now}`).state
const record = (journal: Trade[], state: PaperState, now: number) =>
  recordAccount(journal, state, { mode: 'live', now })

describe('the trade journal', () => {
  it('follows a trade from entry to exit, with its stop moves', () => {
    let state = buy(newAccount(), 1, 1, { stopLoss: 90, note: 'breakout' })
    let journal = record([], state, 1)
    state = setBrackets(state, 'BTCUSDT', { stopLoss: 80 }, prices).state
    journal = record(journal, state, 2)
    state = closePosition(state, 'BTCUSDT', 110, 3, 'x')
    journal = record(journal, state, 3)

    expect(journal).toHaveLength(1)
    expect(journal[0]).toMatchObject({ side: 'long', entry: 100, exit: 110, pnl: 10, reason: 'breakout', exitReason: 'close' })
    expect(journal[0]?.stops.map((move) => move.price)).toEqual([90, 80])
    expect(widenedStops(journal[0] as Trade)).toBe(1)
    expect(record(journal, state, 4)).toBe(journal)
    expect(journalStats(journal).observations[0]).toBe('You moved the stop further away in 1 of 1 trades.')
  })

  it('averages adds and splits a reversal in two', () => {
    let state = buy(newAccount(), 1, 1)
    state = placeOrder(state, { symbol: 'BTCUSDT', side: 'buy', type: 'market', qty: 1 }, { BTCUSDT: 120 }, 2, 'b').state
    state = placeOrder(state, { symbol: 'BTCUSDT', side: 'sell', type: 'market', qty: 3 }, { BTCUSDT: 130 }, 3, 's').state
    const journal = record([], state, 3)
    expect(journal.map((trade) => [trade.side, trade.qty, trade.closedAt])).toEqual([
      ['short', 1, undefined],
      ['long', 2, 3],
    ])
    expect(journal[1]).toMatchObject({ entry: 110, exit: 130, pnl: 40 })
  })

  it('closes trades left behind by a reset, and keeps them out of the figures', () => {
    const journal = record(record([], buy(newAccount(), 1, 1), 1), newAccount(), 2)
    expect(journal[0]?.exitReason).toBe('reset')
    expect(journalStats(journal).trades).toBe(0)
  })

  it('keeps reasons, and gives up pictures when storage is full', () => {
    const saved = new Map<string, string>()
    const store = createJournalStore(() => ({
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => {
        if (value.length > 700) throw new Error('full')
        saved.set(key, value)
      },
    }))
    const trades = record([], buy(newAccount(), 1, 1), 1)
    store.update(() => trades.map((trade) => ({ ...trade, image: 'x'.repeat(700) })))
    store.note(trades[0]?.id as string, 'because')
    expect(store.get()[0]).toMatchObject({ reason: 'because' })
    expect(saved.get('openview:journal')).not.toContain('xxxx')
  })

  it('keeps a reason with its order, also over a reload and a reversal', () => {
    const limit = placeOrder(
      newAccount(),
      { symbol: 'BTCUSDT', side: 'buy', type: 'limit', qty: 1, price: 90, note: 'dip' },
      prices,
      1,
      'l',
    ).state
    const reloaded = parseAccount(JSON.stringify(limit))
    let state = tick(reloaded, 'BTCUSDT', 90, 2)
    state = placeOrder(state, { symbol: 'BTCUSDT', side: 'sell', type: 'market', qty: 2, note: 'turn' }, prices, 3, 's').state
    expect(record([], state, 3).map((trade) => [trade.side, trade.reason])).toEqual([
      ['short', 'turn'],
      ['long', 'dip'],
    ])
  })

  it('knows the stop of a trade that opened and stopped out in one tick', () => {
    const order = { symbol: 'BTCUSDT', side: 'buy', type: 'limit', qty: 1, price: 90, stopLoss: 85 } as const
    const state = tick(placeOrder(newAccount(), order, prices, 1, 'l').state, 'BTCUSDT', 80, 2)
    const journal = record([], state, 2)
    expect(journal[0]?.exitReason).toBe('stop-loss')
    expect(journal[0]?.stops.map((move) => move.price)).toEqual([85])
  })

  it('carries on a trade whose first fills the account has dropped', () => {
    let state = buy(newAccount(), 2, 1, { stopLoss: 90 })
    let journal = record([], state, 1)
    const id = journal[0]?.id
    state = buy(state, 1, 2)
    journal = record(journal, state, 2)
    state = { ...state, fills: [] }
    expect(record(journal, state, 3)).toBe(journal)
    state = closePosition(state, 'BTCUSDT', 110, 4, 'x')
    journal = record(journal, state, 4)
    expect(journal).toHaveLength(1)
    expect(journal[0]).toMatchObject({ id, entry: 100, qty: 3, exit: 110, pnl: 30, exitReason: 'close' })
  })

  it('passes over the tail of an unknown trade, and records a full account’s new ones', () => {
    const many = buy(newAccount(), 2, 1)
    const part = closePosition(many, 'BTCUSDT', 110, 2, 'x')
    expect(record([], { ...part, fills: part.fills.slice(0, 1) }, 2)).toEqual([])
    const other = { ...part.fills[0]!, symbol: 'ETHUSDT', side: 'buy' as const, id: 'e' }
    const full = { ...part, fills: Array.from({ length: 500 }, () => part.fills[0]!) }
    const eth = { symbol: 'ETHUSDT', qty: 2, avgPrice: 110, openedAt: 2 }
    const journal = record([], { ...full, fills: [other, ...full.fills], positions: [eth] }, 3)
    expect(journal.map((trade) => trade.symbol)).toEqual(['ETHUSDT'])
  })

  it('keeps a just recorded trade, however old the replayed bars, when the journal is full', () => {
    const store = createJournalStore(() => null)
    const [trade] = record([], buy(newAccount(), 1, 1), 1)
    const many = Array.from({ length: MAX_TRADES }, (_, i) => ({ ...trade!, id: `live:${i}`, openedAt: 1000 + i }))
    store.update(() => many)
    store.update((journal) => [...journal, { ...trade!, id: 'replay:old', openedAt: 1 }])
    expect(store.get()).toHaveLength(MAX_TRADES)
    expect(store.get().at(-1)?.id).toBe('replay:old')
  })

  it('does not bring back a deleted trade, or one from a cleared journal key', () => {
    const saved = new Map<string, string>()
    const store = createJournalStore(() => ({
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => void saved.set(key, value),
    }))
    const state = buy(newAccount(), 1, 1)
    const keep = () => store.update((journal) => record(journal, state, 1))
    keep()
    store.remove(store.get()[0]?.id as string)
    keep()
    expect(store.get()).toEqual([])
    store.update(() => record([], buy(newAccount(), 1, 5), 5))
    saved.delete('openview:journal')
    expect(store.get()).toEqual([])
  })
})
