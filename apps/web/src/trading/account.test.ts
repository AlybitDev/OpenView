import { describe, expect, it } from 'vitest'
import { cancel, close, configure, follow, forgetPrice, marketsOf, onPrice, priceStore, reset, submitOrder } from './account.ts'
import { paperStore } from './store.ts'

describe('paper account actions', () => {
  it('fills from live prices and reports why something was refused', () => {
    expect(submitOrder({ symbol: 'BTCUSDT', side: 'buy', type: 'market', qty: 1 })).toMatch('No price')
    onPrice('BTCUSDT', 100)
    expect(submitOrder({ symbol: 'BTCUSDT', side: 'buy', type: 'limit', qty: 1, price: 90 })).toBeNull()
    expect(marketsOf(paperStore.get())).toEqual(['BTCUSDT'])
    onPrice('BTCUSDT', 89)
    expect(paperStore.get().positions[0]?.avgPrice).toBe(90)
    expect(close('BTCUSDT')).toBeNull()
    expect(close('BTCUSDT')).toMatch('No position')
    expect(cancel('nope')).toMatch('no longer working')
  })

  it('will not fill from a price that is no longer live', () => {
    onPrice('SOLUSDT', 10)
    follow(['SOLUSDT'])
    forgetPrice('SOLUSDT')
    expect(submitOrder({ symbol: 'SOLUSDT', side: 'buy', type: 'market', qty: 1 })).toMatch('No price')
    onPrice('SOLUSDT', 11)
    follow([])
    expect(priceStore.get().SOLUSDT).toBeUndefined()
  })

  it('checks settings, and a reset starts over', () => {
    expect(configure({ leverage: 500 })).toMatch('Leverage')
    expect(reset({ startingBalance: 1 })).toMatch('Starting balance')
    expect(reset({ startingBalance: 5000, leverage: 10 })).toBeNull()
    expect(paperStore.get()).toMatchObject({ balance: 5000, leverage: 10, fills: [] })
  })
})
