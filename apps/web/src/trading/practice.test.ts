import { describe, expect, it } from 'vitest'
import { paperOrder, paperPosition } from '../data/agentPaper.ts'
import { recordAccount } from './journal.ts'
import { barPath, createPractice } from './practice.ts'

const bar = (time: number, open: number, high: number, low: number, close: number) => ({ time, open, high, low, close, volume: 1 })
const candles = [bar(1, 100, 101, 99, 100), bar(2, 100, 104, 97, 103), bar(3, 103, 108, 102, 107), bar(4, 107, 108, 90, 91)]
const settings = { startingBalance: 1000, leverage: 1, commission: 0 }

describe('practising on replay', () => {
  it('fills stops from the range of the bars as they are revealed', () => {
    const practice = createPractice('BTCUSDT', candles, 0, settings)
    const order = { symbol: 'BTCUSDT', side: 'buy', type: 'market', qty: 1 } as const
    expect(practice.desk.submitOrder({ ...order, stopLoss: 95 })).toBeNull()
    practice.advance(1)
    expect(practice.desk.store.get().positions).toHaveLength(1)
    practice.advance(3)
    const [exit, entry] = practice.desk.store.get().fills
    expect(entry).toMatchObject({ price: 100, time: 1 })
    // The bar fell from its high, so the stop is met on the way down.
    expect(exit).toMatchObject({ reason: 'stop-loss', time: 4, price: 90 })
  })

  it('does not replay bars twice, or let you trade while looking back', () => {
    const practice = createPractice('BTCUSDT', candles, 1, settings)
    practice.advance(2)
    expect(practice.canTrade(1)).toBe(false)
    practice.advance(1)
    expect(practice.clock()).toBe(3)
    expect(practice.canTrade(2)).toBe(true)
  })

  it('closes the open trade when it ends, so the journal has its outcome', () => {
    const practice = createPractice('BTCUSDT', candles, 0, settings)
    practice.desk.submitOrder({ symbol: 'BTCUSDT', side: 'sell', type: 'market', qty: 1 })
    practice.advance(2)
    practice.finish()
    const journal = recordAccount([], practice.desk.store.get(), { mode: 'replay', session: practice.session, now: 3 })
    expect(journal[0]).toMatchObject({ side: 'short', mode: 'replay', pnl: -7, closedAt: 3 })
  })

  it('walks a bar towards its close', () => {
    expect(barPath(bar(1, 10, 12, 8, 11))).toEqual([10, 8, 12, 11])
  })

  it('changes nothing while looking back, by any route, but still ends the session', () => {
    const practice = createPractice('BTCUSDT', candles, 0, settings)
    practice.desk.submitOrder({ symbol: 'BTCUSDT', side: 'buy', type: 'market', qty: 1 })
    practice.advance(2)
    practice.advance(1)
    const before = practice.desk.store.get()
    expect(practice.desk.close('BTCUSDT')).toMatch(/newest bar/)
    expect(practice.desk.reverse('BTCUSDT')).toMatch(/newest bar/)
    expect(practice.desk.protect('BTCUSDT', { stopLoss: 90 })).toMatch(/newest bar/)
    expect(() => paperOrder({ action: 'place', side: 'buy', qty: 1 }, practice)).toThrow(/newest bar/)
    expect(practice.desk.store.get()).toBe(before)
    practice.finish()
    expect(practice.desk.store.get().positions).toEqual([])
  })

  it('refuses a practice order or action for another market', () => {
    const practice = createPractice('BTCUSDT', candles, 0, settings)
    const order = { action: 'place', symbol: 'ETHUSDT', side: 'buy', qty: 1 }
    expect(() => paperOrder(order, practice)).toThrow(/BTCUSDT/)
    expect(() => paperPosition({ action: 'close', symbol: 'ETHUSDT' }, practice)).toThrow(/BTCUSDT/)
  })
})
