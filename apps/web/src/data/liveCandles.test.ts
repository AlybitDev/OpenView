import type { Candle } from '@openview/shared'
import { describe, expect, it } from 'vitest'
import { applyCandle, parseLiveCandle } from './liveCandles.ts'

function candle(time: number, close = 100): Candle {
  return { time, open: close, high: close, low: close, close, volume: 1 }
}

describe('applyCandle', () => {
  it('appends a new interval', () => {
    const series = [candle(1), candle(2)]
    expect(applyCandle(series, candle(3))).toHaveLength(3)
    expect(applyCandle(series, candle(3)).at(-1)?.time).toBe(3)
  })

  it('replaces the in-progress candle', () => {
    const series = [candle(1), candle(2, 100)]
    const next = applyCandle(series, candle(2, 105))
    expect(next).toHaveLength(2)
    expect(next.at(-1)?.close).toBe(105)
  })

  it('replaces an older candle still inside the window', () => {
    const series = [candle(1), candle(2), candle(3)]
    const next = applyCandle(series, candle(2, 99))
    expect(next[1]?.close).toBe(99)
    expect(series[1]?.close).toBe(100)
  })

  it('ignores updates older than the window', () => {
    const series = [candle(10), candle(20)]
    expect(applyCandle(series, candle(5))).toHaveLength(2)
  })

  it('seeds an empty series', () => {
    expect(applyCandle([], candle(1))).toEqual([candle(1)])
  })
})

describe('parseLiveCandle', () => {
  it('parses a payload', () => {
    const payload = JSON.stringify({
      time: 1,
      open: 1,
      high: 2,
      low: 0.5,
      close: 1.5,
      volume: 10,
      closed: false,
    })
    expect(parseLiveCandle(payload)).toEqual({ time: 1, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 })
  })

  it('rejects junk and missing fields', () => {
    expect(parseLiveCandle('nope')).toBeNull()
    expect(parseLiveCandle('[]')).toBeNull()
    expect(parseLiveCandle('{"time":1}')).toBeNull()
    expect(parseLiveCandle('{"time":"1","open":1,"high":2,"low":1,"close":1,"volume":1}')).toBeNull()
  })
})
