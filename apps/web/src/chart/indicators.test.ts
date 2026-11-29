import { describe, expect, it } from 'vitest'
import { ema, lastValue, sma, valueAt } from './indicators.ts'

describe('sma', () => {
  it('averages a rolling window', () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4])
  })

  it('handles a period of one', () => {
    expect(sma([4, 8], 1)).toEqual([4, 8])
  })

  it('returns nothing when the window is longer than the data', () => {
    expect(sma([1, 2], 5)).toEqual([null, null])
  })

  it('rejects an invalid period', () => {
    expect(sma([1, 2, 3], 0)).toEqual([null, null, null])
    expect(sma([1, 2, 3], 1.5)).toEqual([null, null, null])
  })
})

describe('ema', () => {
  it('seeds with the SMA of the first window', () => {
    const values = [1, 2, 3, 4, 5]
    const result = ema(values, 3)
    expect(result.slice(0, 2)).toEqual([null, null])
    expect(result[2]).toBe(2)
  })

  it('applies the smoothing factor afterwards', () => {
    const result = ema([1, 2, 3, 4, 5], 3)
    // multiplier 0.5: 4*0.5 + 2*0.5 = 3, then 5*0.5 + 3*0.5 = 4
    expect(result[3]).toBeCloseTo(3, 10)
    expect(result[4]).toBeCloseTo(4, 10)
  })

  it('tracks a constant series exactly', () => {
    expect(ema([7, 7, 7, 7], 2)).toEqual([null, 7, 7, 7])
  })

  it('rejects an invalid period', () => {
    expect(ema([1, 2], 0)).toEqual([null, null])
  })
})

describe('valueAt', () => {
  it('reads the hovered bar', () => {
    const series = [null, 10, 20] as const
    expect(valueAt(series, 2)).toBe(20)
    expect(valueAt(series, 1)).toBe(10)
  })

  it('keeps warm-up values missing', () => {
    expect(valueAt([null, 10], 0)).toBeNull()
  })

  it('returns null outside the series', () => {
    expect(valueAt([1, 2], -1)).toBeNull()
    expect(valueAt([1, 2], 99)).toBeNull()
  })
})

describe('lastValue', () => {
  it('returns the newest defined value', () => {
    expect(lastValue([null, 1, 2, null])).toBe(2)
  })

  it('returns null when nothing is defined', () => {
    expect(lastValue([null, null])).toBeNull()
    expect(lastValue([])).toBeNull()
  })
})
