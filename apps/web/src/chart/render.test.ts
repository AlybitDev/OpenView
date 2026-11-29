import type { Candle } from './types'
import { describe, expect, it } from 'vitest'
import { dayBoundaries, lastCloseVisible, volumeBars } from './render.ts'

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

describe('lastCloseVisible', () => {
  it('is true only while the newest candle is in the window', () => {
    expect(lastCloseVisible(0, 3, 3)).toBe(true)
    expect(lastCloseVisible(0, 2, 3)).toBe(false)
    expect(lastCloseVisible(2, 3, 3)).toBe(true)
    expect(lastCloseVisible(0, 0, 0)).toBe(false)
  })
})

describe('dayBoundaries', () => {
  it('finds the midnight that crosses a two-day window', () => {
    const start = new Date(2026, 0, 1, 0, 0, 0, 0).getTime()
    const candles = Array.from({ length: 30 }, (_, index) =>
      candle({ time: start + index * 60 * 60 * 1000 }),
    )

    const xs = dayBoundaries(candles, 0, candles.length, plot)
    expect(xs).toHaveLength(1)
    // Candle 24 is the first bar of the second day, centred in its slot.
    expect(xs[0]).toBeCloseTo(24.5 * (100 / 30), 6)
  })

  it('finds nothing inside a single day', () => {
    const start = new Date(2026, 0, 1, 1, 0, 0, 0).getTime()
    const candles = Array.from({ length: 10 }, (_, index) =>
      candle({ time: start + index * 60 * 60 * 1000 }),
    )
    expect(dayBoundaries(candles, 0, candles.length, plot)).toEqual([])
  })
})
