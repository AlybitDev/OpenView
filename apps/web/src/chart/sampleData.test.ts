import { describe, expect, it } from 'vitest'
import { generateCandles } from './sampleData'

describe('generateCandles', () => {
  it('is deterministic for a given seed', () => {
    expect(generateCandles({ seed: 7 })).toEqual(generateCandles({ seed: 7 }))
  })

  it('differs between seeds', () => {
    const a = generateCandles({ seed: 1, count: 20 })
    const b = generateCandles({ seed: 2, count: 20 })
    expect(a.map((c) => c.close)).not.toEqual(b.map((c) => c.close))
  })

  it('produces valid OHLC bars', () => {
    for (const candle of generateCandles({ count: 200 })) {
      expect(candle.high).toBeGreaterThanOrEqual(Math.max(candle.open, candle.close))
      expect(candle.low).toBeLessThanOrEqual(Math.min(candle.open, candle.close))
      expect(candle.low).toBeGreaterThan(0)
      expect(candle.volume).toBeGreaterThan(0)
      expect(Number.isFinite(candle.close)).toBe(true)
    }
  })

  it('spaces bars evenly and ends at the requested time', () => {
    const interval = 60_000
    const endTime = Date.UTC(2026, 0, 1, 12)
    const candles = generateCandles({ count: 10, interval, endTime })

    expect(candles).toHaveLength(10)
    expect(candles[9].time).toBe(endTime)
    for (let i = 1; i < candles.length; i += 1) {
      expect(candles[i].time - candles[i - 1].time).toBe(interval)
    }
  })
})
