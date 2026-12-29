import { describe, expect, it } from 'vitest'
import { closePosition, newAccount, placeOrder, setBrackets, type PaperState } from './engine.ts'
import { journalStats, recordAccount, widenedStops, type Trade } from './journal.ts'
import { createJournalStore } from './journalStore.ts'

const prices = { BTCUSDT: 100 }
const buy = (state: PaperState, qty: number, now: number, extra = {}) =>
  placeOrder(state, { symbol: 'BTCUSDT', side: 'buy', type: 'market', qty, ...extra }, prices, now, `o${now}`).state
const record = (journal: Trade[], state: PaperState, now: number) =>
  recordAccount(journal, state, { mode: 'live', now, reasonFor: () => 'breakout' })

describe('the trade journal', () => {
  it('follows a trade from entry to exit, with its stop moves', () => {
    let state = buy(newAccount(), 1, 1, { stopLoss: 90 })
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
    let saved = ''
    const store = createJournalStore(() => ({
      getItem: () => saved || null,
      setItem: (_key, value) => {
        if (value.length > 600) throw new Error('full')
        saved = value
      },
    }))
    const trades = record([], buy(newAccount(), 1, 1), 1)
    store.update(() => trades.map((trade) => ({ ...trade, image: 'x'.repeat(700) })))
    store.note(trades[0]?.id as string, 'because')
    expect(store.get()[0]).toMatchObject({ reason: 'because' })
    expect(saved).not.toContain('xxxx')
  })
})
