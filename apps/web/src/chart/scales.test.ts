import { describe, expect, it } from 'vitest'
import {
  candleWidth,
  clampPriceZoom,
  indexToX,
  linearScale,
  MAX_PRICE_ZOOM,
  niceTicks,
  priceExtent,
  priceToY,
  scalePriceExtent,
  visibleRange,
  xToIndex,
  yToPrice,
  type PlotRect,
} from './scales'
import type { Candle } from './types'

const plot: PlotRect = { x: 0, y: 0, width: 100, height: 100 }

function candle(low: number, high: number, open = low, close = high): Candle {
  return { time: 0, open, high, low, close, volume: 1 }
}

describe('linearScale', () => {
  it('maps the domain onto the range', () => {
    const scale = linearScale(0, 10, 0, 100)
    expect(scale(0)).toBe(0)
    expect(scale(5)).toBe(50)
    expect(scale(10)).toBe(100)
  })

  it('supports inverted ranges', () => {
    const scale = linearScale(0, 10, 100, 0)
    expect(scale(2.5)).toBe(75)
  })

  it('collapses a zero-width domain to the middle instead of dividing by zero', () => {
    const scale = linearScale(7, 7, 0, 100)
    expect(scale(7)).toBe(50)
    expect(Number.isFinite(scale(1000))).toBe(true)
  })
})

describe('priceToY / yToPrice', () => {
  const extent = { min: 10, max: 20 }

  it('puts higher prices closer to the top', () => {
    expect(priceToY(20, extent, plot)).toBe(0)
    expect(priceToY(10, extent, plot)).toBe(100)
    expect(priceToY(15, extent, plot)).toBe(50)
  })

  it('round-trips', () => {
    for (const price of [10, 12.5, 15, 19.99]) {
      expect(yToPrice(priceToY(price, extent, plot), extent, plot)).toBeCloseTo(price, 10)
    }
  })
})

describe('indexToX / xToIndex', () => {
  it('centres each candle in its slot', () => {
    expect(indexToX(0, 0, 10, plot)).toBe(5)
    expect(indexToX(9, 0, 10, plot)).toBe(95)
  })

  it('offsets by the plot origin and the visible window', () => {
    const offset: PlotRect = { x: 20, y: 0, width: 100, height: 100 }
    expect(indexToX(50, 50, 60, offset)).toBe(25)
  })

  it('finds the nearest candle and clamps to the window', () => {
    expect(xToIndex(5, 0, 10, plot)).toBe(0)
    expect(xToIndex(95, 0, 10, plot)).toBe(9)
    expect(xToIndex(-500, 0, 10, plot)).toBe(0)
    expect(xToIndex(5000, 0, 10, plot)).toBe(9)
  })

  it('returns the window start for an empty window', () => {
    expect(xToIndex(50, 3, 3, plot)).toBe(3)
  })
})

describe('candleWidth', () => {
  it('leaves a gap between candles', () => {
    expect(candleWidth(plot, 10)).toBeCloseTo(7, 10)
  })

  it('caps the body width so a handful of candles stay readable', () => {
    expect(candleWidth(plot, 1)).toBe(24)
    expect(candleWidth(plot, 2)).toBe(24)
  })

  it('never goes below one pixel', () => {
    expect(candleWidth(plot, 1000)).toBe(1)
  })

  it('is zero for an empty window', () => {
    expect(candleWidth(plot, 0)).toBe(0)
  })
})

describe('visibleRange', () => {
  it('clamps to the available data', () => {
    expect(visibleRange(100, { from: -10, to: 250 })).toEqual({ from: 0, to: 100 })
    expect(visibleRange(100, { from: 20, to: 40 })).toEqual({ from: 20, to: 40 })
  })

  it('never produces to < from', () => {
    const range = visibleRange(100, { from: 80, to: 10 })
    expect(range.to).toBeGreaterThanOrEqual(range.from)
  })
})

describe('priceExtent', () => {
  it('pads the high/low range', () => {
    expect(priceExtent([candle(10, 20)], 0.1)).toEqual({ min: 9, max: 21 })
  })

  it('covers every candle, not just the first', () => {
    const extent = priceExtent([candle(10, 12), candle(8, 30), candle(11, 13)], 0)
    expect(extent).toEqual({ min: 8, max: 30 })
  })

  it('handles an empty series', () => {
    expect(priceExtent([])).toEqual({ min: 0, max: 1 })
  })

  it('gives a flat series some vertical space', () => {
    const extent = priceExtent([candle(50, 50)])
    expect(extent.max).toBeGreaterThan(extent.min)
  })
})

describe('scalePriceExtent', () => {
  it('returns the same extent at 1x', () => {
    const extent = { min: 100, max: 200 }
    expect(scalePriceExtent(extent, 1)).toBe(extent)
  })

  it('zooms in around the midpoint', () => {
    expect(scalePriceExtent({ min: 100, max: 200 }, 2)).toEqual({ min: 125, max: 175 })
  })

  it('zooms out around the midpoint', () => {
    expect(scalePriceExtent({ min: 100, max: 200 }, 0.5)).toEqual({ min: 50, max: 250 })
  })

  it('clamps the zoom instead of inverting the extent', () => {
    const extent = scalePriceExtent({ min: 100, max: 200 }, 1_000)
    expect(extent.min).toBeLessThan(extent.max)
    expect(extent).toEqual(scalePriceExtent({ min: 100, max: 200 }, MAX_PRICE_ZOOM))
  })

  it('falls back to the fit range for invalid input', () => {
    const extent = { min: 100, max: 200 }
    expect(scalePriceExtent(extent, Number.NaN)).toEqual(extent)
    expect(clampPriceZoom(Number.NaN)).toBe(1)
  })
})

describe('niceTicks', () => {
  it('produces evenly spaced round numbers inside the range', () => {
    const ticks = niceTicks(0, 100, 5)
    expect(ticks).toEqual([0, 20, 40, 60, 80, 100])
  })

  it('stays within the extent', () => {
    const ticks = niceTicks(12.3, 87.6, 4)
    expect(ticks.length).toBeGreaterThan(2)
    expect(ticks[0]).toBeGreaterThanOrEqual(12.3)
    expect(ticks[ticks.length - 1]).toBeLessThanOrEqual(87.6)
  })

  it('is ascending with a constant step', () => {
    const ticks = niceTicks(3.2, 41.9, 5)
    const step = ticks[1] - ticks[0]
    for (let i = 2; i < ticks.length; i += 1) {
      expect(ticks[i] - ticks[i - 1]).toBeCloseTo(step, 10)
    }
  })

  it('degrades gracefully on bad input', () => {
    expect(niceTicks(10, 10)).toEqual([10])
    expect(niceTicks(20, 10)).toEqual([])
    expect(niceTicks(Number.NaN, 10)).toEqual([])
  })

  it('terminates on a near-equal range', () => {
    const ticks = niceTicks(1, 1 + Number.EPSILON)
    expect(ticks.length).toBeLessThanOrEqual(6)
    expect(ticks.length).toBeGreaterThan(0)
    for (let i = 1; i < ticks.length; i += 1) {
      expect(ticks[i]).toBeGreaterThan(ticks[i - 1])
    }

    const large = niceTicks(1e15, 1e15 + 1)
    expect(large.length).toBeLessThanOrEqual(6)
    for (let i = 1; i < large.length; i += 1) {
      expect(large[i]).toBeGreaterThan(large[i - 1])
    }
  })
})
