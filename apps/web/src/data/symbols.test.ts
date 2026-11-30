import { describe, expect, it } from 'vitest'
import { describeSymbol, symbolAccent } from './symbols.ts'

describe('describeSymbol', () => {
  it('splits a known pair and names both sides', () => {
    expect(describeSymbol('BTCUSDT')).toMatchObject({
      base: 'BTC',
      quote: 'USDT',
      title: 'Bitcoin / TetherUS',
      market: 'CRYPTO',
    })
  })

  it('prefers the longest matching quote', () => {
    expect(describeSymbol('ETHBTC')).toMatchObject({ base: 'ETH', quote: 'BTC' })
    expect(describeSymbol('BTCFDUSD')).toMatchObject({ base: 'BTC', quote: 'FDUSD' })
    expect(describeSymbol('BTCUSDT')).toMatchObject({ base: 'BTC', quote: 'USDT' })
    expect(describeSymbol('BTCUSD')).toMatchObject({
      base: 'BTC',
      quote: 'USD',
      title: 'Bitcoin / US Dollar',
    })
  })

  it('is case insensitive and trims', () => {
    expect(describeSymbol(' solusdt ')).toMatchObject({ base: 'SOL', title: 'Solana / TetherUS' })
  })

  it('falls back to the raw ticker for unknown assets', () => {
    expect(describeSymbol('FOOUSDT')).toMatchObject({ base: 'FOO', title: 'FOO / TetherUS' })
    expect(describeSymbol('XYZ')).toMatchObject({ base: 'XYZ', quote: '', title: 'XYZ' })
  })

  it('does not mistake a base for a quote', () => {
    expect(describeSymbol('USDTTRY')).toMatchObject({ base: 'USDT', quote: 'TRY' })
  })
})

describe('symbolAccent', () => {
  it('is stable for the same symbol', () => {
    expect(symbolAccent('BTCUSDT')).toBe(symbolAccent('BTCUSDT'))
  })

  it('produces a css hsl colour', () => {
    expect(symbolAccent('ETHUSDT')).toMatch(/^hsl\(\d+ 62% 52%\)$/)
  })
})
