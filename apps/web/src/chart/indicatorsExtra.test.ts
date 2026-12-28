import { describe, expect, it } from 'vitest'
import { buildIndicators, definition, INDICATOR_TYPES, legendRows, searchIndicators } from './indicatorCatalog'
import * as x from './indicatorsExtra'
import type { Candle } from './types'

const bar = (close: number, high = close + 1, low = close - 1, volume = 10, time = 0): Candle => ({
  time,
  open: close,
  high,
  low,
  close,
  volume,
})
const rising = Array.from({ length: 120 }, (_, i) => bar(100 + i, 101 + i, 99 + i, 10, i * 60_000))
const at = (values: readonly (number | null)[], i: number) => values[i]

describe('moving averages', () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]

  it('weights and smooths as defined', () => {
    expect(x.wma(values, 3)).toEqual([null, null, 14 / 6, 20 / 6, 26 / 6, 32 / 6, 38 / 6, 44 / 6, 50 / 6, 56 / 6])
    expect(x.rma([3, 3, 9], 2)).toEqual([null, 3, 6])
    expect(x.vwma([bar(1, 2, 0, 1), bar(4, 5, 3, 3)], 2)).toEqual([null, 13 / 4])
  })

  it('tracks a straight line without lag (DEMA, TEMA) or nearly so (HMA)', () => {
    expect(at(x.dema(values, 3), 9)).toBeCloseTo(10, 6)
    expect(at(x.tema(values, 3), 9)).toBeCloseTo(10, 6)
    expect(at(x.hma(values, 4), 9)).toBeCloseTo(10, 6)
  })
})

describe('trend and momentum', () => {
  it('reads a steady rise as a rise', () => {
    const n = rising.length - 1
    expect(at(x.supertrend(rising, 10, 3).up, n)).toBeLessThan(rising[n]?.low ?? 0)
    expect(at(x.supertrend(rising, 10, 3).down, n)).toBeNull()
    expect(at(x.psar(rising, 0.02, 0.2), n)).toBeLessThan(rising[n]?.low ?? 0)
    expect(at(x.dmi(rising, 14).minus, n)).toBe(0)
    expect(at(x.dmi(rising, 14).adx, n)).toBeCloseTo(100, 6)
    expect(at(x.aroon(rising, 14).up, n)).toBe(100)
    expect(at(x.aroon(rising, 14).down, n)).toBe(0)
  })

  it('computes the oscillators', () => {
    const closes = rising.map((c) => c.close)
    expect(at(x.momentum(closes, 10), 20)).toBe(10)
    expect(at(x.roc(closes, 10), 10)).toBeCloseTo(10, 10)
    expect(at(x.williamsR(rising, 14), 20)).toBeCloseTo(-100 / 15, 10)
    expect(at(x.cci(rising, 20), 30)).toBeCloseTo(9.5 / (0.015 * 5), 10)
    expect(at(x.awesome(rising, 5, 34), 60)).toBeCloseTo(14.5, 10)
    expect(at(x.stdev([2, 4, 4, 4, 5, 5, 7, 9], 8), 7)).toBe(2)
    expect(at(x.trix(closes, 5), 100)).toBeGreaterThan(0)
    expect(at(x.stochRsi(closes, 14, 14, 3, 3).d, 80)).toBe(50)
  })

  it('places the Ichimoku spans ahead and the lagging line behind', () => {
    const cloud = x.ichimoku(rising, 9, 26, 52, 26)
    expect(cloud.spanA).toHaveLength(rising.length + 26)
    expect(at(cloud.conversion, 8)).toBe(104)
    expect(at(cloud.spanB, 51 + 26)).toBe((99 + 152) / 2)
    expect(at(cloud.lagging, 0)).toBe(126)
    expect(cloud.lagging.at(-1)).toBeNull()
  })
})

describe('edge cases', () => {
  it('reads a flat decimal window as zero', () => {
    const flat = Array.from({ length: 20 }, () => bar(0.1, 0.1, 0.1))
    expect(x.cci(flat, 20).at(-1)).toBe(0)
  })

  it('never lets the SAR factor exceed its maximum', () => {
    const bars = [[10, 8, 9], [12, 9, 11], [14, 11, 13], [10, 7, 8], [9, 8, 8.5], [9, 8, 8.5]].map(
      ([high, low, close]) => bar(close as number, high, low),
    )
    expect(x.psar(bars, 0.02, 0.001).at(-1)).toBeCloseTo(13.993, 3)
  })

  it('finds rolling extremes as a full scan would', () => {
    const wavy = Array.from({ length: 200 }, (_, i) => bar(100 + Math.round(10 * Math.sin(i * 1.7)) + (i % 7)))
    const { upper, lower } = x.donchian(wavy, 13)
    const { up } = x.aroon(wavy, 13)
    for (let i = 13; i < wavy.length; i += 1) {
      const window = wavy.slice(i - 12, i + 1)
      expect(upper[i]).toBe(Math.max(...window.map((c) => c.high)))
      expect(lower[i]).toBe(Math.min(...window.map((c) => c.low)))
      const highs = wavy.slice(i - 13, i + 1).map((c) => c.high)
      expect(up[i]).toBeCloseTo((100 * highs.lastIndexOf(Math.max(...highs))) / 13, 10)
    }
  })

  it('draws the chosen colour, and leaves bars two-toned until one is chosen', () => {
    const build = (type: 'supertrend' | 'ao', color: string) =>
      buildIndicators(rising, [{ id: 'a', type, color, params: { period: 10, factor: 3, fast: 5, slow: 34 } }])
    expect(build('supertrend', '#ffffff').overlays[0]?.color).toBe('#ffffff')
    expect(build('ao', '#ffffff').studies[0]?.tint).toBe('#ffffff')
    expect(build('ao', definition('ao').color).studies[0]?.tint).toBeUndefined()
  })
})

describe('volume', () => {
  const candles = [bar(10, 11, 9, 5), bar(11, 11, 9, 7), bar(10, 12, 10, 3)]

  it('accumulates by direction and position in the bar', () => {
    expect(x.obv(candles)).toEqual([0, 7, 4])
    expect(x.adl(candles)).toEqual([0, 7, 4])
    expect(at(x.cmf(candles, 3), 2)).toBeCloseTo(4 / 15, 10)
    expect(at(x.mfi(rising, 14), 20)).toBe(100)
    expect(at(x.donchian(candles, 3).upper, 2)).toBe(12)
    expect(at(x.keltner(rising, 20, 2).upper, 60)).toBeGreaterThan(at(x.keltner(rising, 20, 2).middle, 60) ?? 0)
  })
})

describe('indicator catalogue', () => {
  it('computes every indicator, aligned with the candles, from its defaults', () => {
    const list = INDICATOR_TYPES.map((type) => ({
      id: type,
      type,
      color: '#000000',
      params: Object.fromEntries(definition(type).params.map((p) => [p.key, p.value])),
    }))
    const { overlays, studies } = buildIndicators(rising, list)
    for (const series of [...overlays, ...studies]) {
      expect(series.values.length).toBeGreaterThanOrEqual(rising.length)
      // A steady rise has no falling Supertrend, and the AO is bars only.
      expect(series.values.some((value) => value !== null)).toBe(!['ao', 'supertrend-down'].includes(series.id))
      expect(series.values.every((value) => value === null || Number.isFinite(value))).toBe(true)
    }
    expect(INDICATOR_TYPES).toHaveLength(34)
    expect(buildIndicators([], list)).toEqual({ overlays: [], studies: [] })
  })

  it('gives each indicator one legend row, whatever it draws', () => {
    const { overlays } = buildIndicators(rising, [
      { id: 'bb-1', type: 'bb', color: '#000000', params: { period: 20, width: 2 } },
      { id: 'ema-1', type: 'ema', color: '#000000', params: { period: 9 } },
    ])
    expect(legendRows(overlays).map((row) => [row.label, row.lines.length])).toEqual([
      ['BB 20 2', 3],
      ['EMA 9', 1],
    ])
  })

  it('finds indicators by name, short name or group', () => {
    expect(searchIndicators('hull')).toEqual(['hma'])
    expect(searchIndicators('volatility')).toContain('keltner')
  })
})
