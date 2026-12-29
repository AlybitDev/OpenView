import { describe, expect, it } from 'vitest'
import { describeCall } from './describe.ts'

describe('describeCall', () => {
  it('says what a call acted on in a few words', () => {
    expect(describeCall({ symbol: 'ETHUSDT', interval: '4h' })).toBe('ETHUSDT · 4h')
    expect(describeCall({ symbol: 'BTCUSDT', levels: [{ price: 1 }, { price: 2 }] })).toBe('BTCUSDT · 2 levels')
    expect(describeCall({ types: ['rsi', 'ema'], limit: 200 })).toBe('rsi, ema · limit 200')
    expect(describeCall({ add: [{ type: 'rsi' }, { type: 'ema' }] })).toBe('rsi, ema')
  })

  it('stays short and leaves pictures out', () => {
    expect(describeCall({ picture: 'data:image/png;base64,AAAA' })).toBeUndefined()
    expect(describeCall({ text: 'x'.repeat(500) })).toHaveLength(41)
    expect(describeCall(null)).toBeUndefined()
    expect(describeCall({})).toBeUndefined()
  })
})
