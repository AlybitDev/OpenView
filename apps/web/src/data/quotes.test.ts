import { describe, expect, it } from 'vitest'
import { quoteFromCandles } from './quotes.ts'

function candle(close: number, volume = 10, open = close): {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
} {
  return { time: 0, open, high: Math.max(open, close), low: Math.min(open, close), close, volume }
}

describe('quoteFromCandles', () => {
  it('returns null without candles', () => {
    expect(quoteFromCandles('BTCUSDT', [])).toBeNull()
  })

  it('computes the change against the previous daily close', () => {
    const quote = quoteFromCandles('BTCUSDT', [candle(100), candle(110)])
    expect(quote).toMatchObject({
      symbol: 'BTCUSDT',
      price: 110,
      previousClose: 100,
      change: 10,
    })
    expect(quote?.changePercent).toBeCloseTo(10, 10)
  })

  it('falls back to the open when there is only one bar', () => {
    const quote = quoteFromCandles('BTCUSDT', [candle(105, 10, 100)])
    expect(quote).toMatchObject({ previousClose: 100, change: 5, changePercent: 5 })
  })

  it('averages the previous bars, not today', () => {
    const candles = [candle(100, 10), candle(101, 20), candle(102, 30), candle(103, 300)]
    const quote = quoteFromCandles('BTCUSDT', candles)
    expect(quote?.averageVolume).toBeCloseTo(20, 10)
    expect(quote?.volume).toBe(300)
  })

  it('uses today when there is no history for the average', () => {
    expect(quoteFromCandles('BTCUSDT', [candle(100, 42)])?.averageVolume).toBe(42)
  })

  it('handles a zero previous close without dividing by zero', () => {
    const quote = quoteFromCandles('BTCUSDT', [candle(0), candle(0)])
    expect(quote?.changePercent).toBe(0)
  })

  it('normalises the symbol', () => {
    expect(quoteFromCandles('ethusdt', [candle(1)])?.symbol).toBe('ETHUSDT')
  })
})
