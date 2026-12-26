import type { Candle } from './types'
import { describe, expect, it } from 'vitest'
import { barsIn, volumeBars } from './render.ts'

const plot = { x: 0, y: 0, width: 100, height: 100 }

function candle(partial: Partial<Candle> = {}): Candle {
  return { time: 0, open: 100, high: 110, low: 90, close: 105, volume: 10, ...partial }
}

describe('volumeBars', () => {
  it('scales the tallest bar to the pane and keeps the rest proportional', () => {
    const candles = [
      candle({ volume: 10 }),
      candle({ volume: 20 }),
      candle({ volume: 40 }),
    ]
    const bars = volumeBars(candles, 0, 3, plot, 50)

    expect(bars.map((bar) => bar.height)).toEqual([12, 24, 48])
    expect(bars.every((bar) => bar.y + bar.height === plot.y + plot.height)).toBe(true)
  })

  it('marks direction from the candle body', () => {
    const bars = volumeBars(
      [candle({ open: 100, close: 99 }), candle({ open: 100, close: 101 })],
      0,
      2,
      plot,
      40,
    )
    expect(bars.map((bar) => bar.up)).toEqual([false, true])
  })

  it('draws nothing when there is no volume', () => {
    expect(volumeBars([candle({ volume: 0 })], 0, 1, plot, 40)).toEqual([])
    expect(volumeBars([], 0, 0, plot, 40)).toEqual([])
  })

  it('skips indices outside the candle array', () => {
    expect(volumeBars([candle()], 0, 5, plot, 40)).toHaveLength(1)
  })

  it('keeps a minimum one-pixel bar', () => {
    const bars = volumeBars([candle({ volume: 1 }), candle({ volume: 1000 })], 0, 2, plot, 40)
    expect(bars[0]?.height).toBe(1)
  })
})

describe('barsIn', () => {
  it('covers partly visible bars and stays inside the data', () => {
    expect(barsIn(-3.5, 2.2, 10)).toEqual({ first: 0, end: 3 })
    expect(barsIn(7.6, 14, 10)).toEqual({ first: 7, end: 10 })
  })
})
