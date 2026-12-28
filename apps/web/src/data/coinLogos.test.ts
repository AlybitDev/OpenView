import { describe, expect, it } from 'vitest'
import { coinLogo } from './coinLogos.ts'

describe('coin logos', () => {
  it('finds a logo by base asset and has none for unknown ones', () => {
    expect(coinLogo('BTC')).toBeDefined()
    expect(coinLogo('USDT')).toBeDefined()
    expect(coinLogo('NOPE')).toBeUndefined()
  })
})
