import { describe, expect, it } from 'vitest'
import { onPrice } from '../trading/account.ts'
import { describePaper, paperAccount, paperOrder, paperPosition } from './agentPaper.ts'

describe('assistant paper trading', () => {
  it('places, protects, closes and resets like a person', () => {
    onPrice('ETHUSDT', 2000)
    paperOrder({ action: 'place', symbol: 'ethusdt', side: 'buy', qty: 2, stop_loss: 1900 })
    expect(describePaper()).toMatchObject({ positions: [{ symbol: 'ETHUSDT', qty: 2, stopLoss: 1900 }] })
    paperPosition({ action: 'protect', symbol: 'ETHUSDT', stop_loss: null, take_profit: 2100 })
    onPrice('ETHUSDT', 2150)
    expect(describePaper()).toMatchObject({ positions: [], balance: 100_200 })
    expect(paperAccount({ action: 'reset', starting_balance: 1000 })).toMatchObject({ balance: 1000 })
  })

  it('refuses a market it cannot get a live price for', async () => {
    await expect(paperOrder({ action: 'place', symbol: 'SOLUSDT', side: 'buy', qty: 1 })).rejects.toThrow('No live price')
  })

  it('names a missing position without waiting, and says whether changes are saved', () => {
    expect(() => paperPosition({ action: 'close', symbol: 'DOGEUSDT' })).toThrow('No position in DOGEUSDT')
    expect(describePaper()).toHaveProperty('saved')
  })

  it('explains what it refuses', () => {
    onPrice('ETHUSDT', 2000)
    expect(() => paperOrder({ action: 'place', symbol: 'ETHUSDT', side: 'buy', qty: 1000 })).toThrow('Not enough funds')
    expect(() => paperOrder({ action: 'place', symbol: 'ETHUSDT', side: 'up', qty: 1 })).toThrow('side')
    expect(() => paperAccount({ action: 'settings', starting_balance: 5 })).toThrow('reset')
  })
})
