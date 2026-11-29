import type { Interval } from '@openview/shared'
import { describe, expect, it } from 'vitest'
import { formatSignedPrice, intervalName } from './format.ts'

describe('formatSignedPrice', () => {
  it('keeps a plus on gains and the minus on losses', () => {
    expect(formatSignedPrice(65.867)).toBe('+65.87')
    expect(formatSignedPrice(-9.75)).toBe('-9.75')
    expect(formatSignedPrice(0)).toBe('0.00')
  })
})

describe('intervalName', () => {
  it('spells out the interval for menus', () => {
    const cases: [Interval, string][] = [
      ['1m', '1 minute'],
      ['5m', '5 minutes'],
      ['15m', '15 minutes'],
      ['1h', '1 hour'],
      ['4h', '4 hours'],
      ['1d', '1 day'],
    ]
    for (const [interval, name] of cases) {
      expect(intervalName(interval)).toBe(name)
    }
  })
})
