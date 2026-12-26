import { describe, expect, it } from 'vitest'
import { ema, lastValue, macd, rsi, sma, valueAt, atr, bollinger, stochastic, vwap } from './indicators.ts'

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

describe('rsi', () => {
  it('leaves the warm-up empty and then reads the last bar', () => {
    const result = rsi([1, 2, 3, 4, 5], 3)
    expect(result.slice(0, 3)).toEqual([null, null, null])
    expect(result[3]).toBe(100)
    expect(result[4]).toBe(100)
  })

  it('reads zero when every change is a loss', () => {
    expect(rsi([5, 4, 3, 2, 1], 3)[3]).toBe(0)
  })

  it('reads 50 for a flat series', () => {
    expect(rsi([7, 7, 7, 7, 7], 3)[4]).toBe(50)
  })

  it('rejects an invalid period and short input', () => {
    expect(rsi([1, 2, 3], 0)).toEqual([null, null, null])
    expect(rsi([1, 2], 14)).toEqual([null, null])
  })
})

describe('macd', () => {
  it('is zero for a flat series once both EMAs are seeded', () => {
    const result = macd([5, 5, 5, 5, 5, 5], 2, 4, 2)
    expect(result.macd[3]).toBeCloseTo(0, 10)
    expect(result.histogram[4]).toBeCloseTo(0, 10)
  })

  it('aligns the signal with the MACD warm-up', () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8]
    const result = macd(values, 2, 3, 2)
    expect(result.macd.slice(0, 2)).toEqual([null, null])
    expect(result.signal.slice(0, 3)).toEqual([null, null, null])
    expect(result.signal[3]).not.toBeNull()
  })

  it('keeps every series the same length as the input', () => {
    const values = Array.from({ length: 12 }, (_, index) => index + 1)
    const result = macd(values, 3, 5, 3)
    expect(result.macd).toHaveLength(12)
    expect(result.signal).toHaveLength(12)
    expect(result.histogram).toHaveLength(12)
  })
})

const bar = (high: number, low: number, close: number, volume = 1, time = 0) => ({
  time,
  open: close,
  high,
  low,
  close,
  volume,
})

describe('bollinger', () => {
  it('collapses onto the average for a flat series', () => {
    const bands = bollinger([5, 5, 5], 3)
    expect([bands.upper[2], bands.middle[2], bands.lower[2]]).toEqual([5, 5, 5])
  })

  it('spreads by the population deviation', () => {
    expect(bollinger([1, 3], 2, 2).upper[1]).toBe(4)
  })
})

describe('vwap', () => {
  it('weights by volume and restarts each day', () => {
    const day = 86_400_000
    expect(vwap([bar(10, 10, 10, 1), bar(20, 20, 20, 3), bar(30, 30, 30, 1, day)])).toEqual([10, 17.5, 30])
  })
})

describe('stochastic', () => {
  it('places the close within the recent range', () => {
    const { k, d } = stochastic([bar(10, 0, 5), bar(10, 0, 10), bar(10, 0, 0)], 2, 2)
    expect(k).toEqual([null, 100, 0])
    expect(d).toEqual([null, null, 50])
  })
})

describe('atr', () => {
  it('counts gaps from the previous close', () => {
    expect(atr([bar(12, 10, 11), bar(21, 20, 20)], 2)).toEqual([null, 6])
  })
})
