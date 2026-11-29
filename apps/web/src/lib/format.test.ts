import type { Interval } from '@openview/shared'
import { describe, expect, it } from 'vitest'
import {
  formatAdaptive,
  formatClock,
  formatCountdown,
  formatSignedAdaptive,
  formatSignedPrice,
  formatTimezoneOffset,
  intervalName,
} from './format.ts'

describe('formatSignedPrice', () => {
  it('keeps a plus on gains and the minus on losses', () => {
    expect(formatSignedPrice(65.867)).toBe('+65.87')
    expect(formatSignedPrice(-9.75)).toBe('-9.75')
    expect(formatSignedPrice(0)).toBe('0.00')
  })
})

describe('formatAdaptive', () => {
  it('drops cents for thousands and keeps them below', () => {
    expect(formatAdaptive(60_602)).toBe('60,602')
    expect(formatAdaptive(1_671.36)).toBe('1,671.36')
  })

  it('keeps significant digits for small prices', () => {
    expect(formatAdaptive(0.0582877)).toBe('0.0582877')
    expect(formatAdaptive(0.0015724)).toBe('0.0015724')
    expect(formatAdaptive(0.00001234)).toBe('0.00001234')
    expect(formatSignedAdaptive(0.00148)).toBe('+0.00148')
  })

  it('handles zero without a wall of decimals', () => {
    expect(formatAdaptive(0)).toBe('0.00')
  })
})

describe('formatSignedAdaptive', () => {
  it('signs gains', () => {
    expect(formatSignedAdaptive(1284)).toBe('+1,284')
    expect(formatSignedAdaptive(-18.51)).toBe('-18.51')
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

describe('formatClock', () => {
  it('renders 24-hour local time with seconds', () => {
    const time = new Date(2026, 10, 29, 18, 33, 4).getTime()
    expect(formatClock(time)).toBe('18:33:04')
  })
})

describe('formatTimezoneOffset', () => {
  it('uses whole hours without decimals', () => {
    expect(formatTimezoneOffset(-300)).toBe('UTC-5')
    expect(formatTimezoneOffset(0)).toBe('UTC')
    expect(formatTimezoneOffset(120)).toBe('UTC+2')
  })

  it('keeps half-hour zones readable', () => {
    expect(formatTimezoneOffset(330)).toBe('UTC+5:30')
    expect(formatTimezoneOffset(-210)).toBe('UTC-3:30')
  })
})

describe('formatCountdown', () => {
  it('shows minutes and seconds under an hour', () => {
    expect(formatCountdown(0)).toBe('00:00')
    expect(formatCountdown(59_000)).toBe('00:59')
    expect(formatCountdown(754_000)).toBe('12:34')
  })

  it('shows hours when the bar is long', () => {
    expect(formatCountdown(3_723_000)).toBe('1:02:03')
  })

  it('clamps negatives to zero', () => {
    expect(formatCountdown(-5000)).toBe('00:00')
  })
})
