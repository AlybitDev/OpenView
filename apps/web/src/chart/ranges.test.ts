import type { Candle } from '@openview/shared'
import { describe, expect, it } from 'vitest'
import { presetCovered, presetCutoff, presetLost, rangeForPreset, PRESET_INTERVAL, RANGE_PRESETS } from './ranges.ts'

const HOUR = 60 * 60 * 1000
const START = Date.UTC(2026, 10, 1)

function hourly(count: number, start = START): Candle[] {
  return Array.from({ length: count }, (_, index) => ({
    time: start + index * HOUR,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 1,
  }))
}

describe('presetCutoff', () => {
  it('measures fixed spans back from the newest candle', () => {
    const newest = Date.UTC(2026, 10, 30, 12)
    expect(presetCutoff('1D', newest)).toBe(newest - 24 * HOUR)
    expect(presetCutoff('5D', newest)).toBe(newest - 5 * 24 * HOUR)
    expect(presetCutoff('3M', newest)).toBe(newest - 90 * 24 * HOUR)
  })

  it('starts YTD at 1 January UTC and has no cutoff for All', () => {
    const newest = Date.UTC(2026, 10, 30, 12)
    expect(presetCutoff('YTD', newest)).toBe(Date.UTC(2026, 0, 1))
    expect(presetCutoff('All', newest)).toBeNull()
  })
})

describe('presetCovered', () => {
  it('rejects a preset longer than the loaded window', () => {
    const candles = hourly(100)
    expect(presetCovered(candles, '1D')).toBe(true)
    expect(presetCovered(candles, '3M')).toBe(false)
  })

  it('accepts a preset once enough history is loaded', () => {
    expect(presetCovered(hourly(2200), '3M')).toBe(true)
  })

  it('keeps All tied to having data', () => {
    expect(presetCovered([], 'All')).toBe(false)
    expect(presetCovered(hourly(1), 'All')).toBe(true)
  })
})

describe('rangeForPreset', () => {
  it('returns null without data', () => {
    expect(rangeForPreset([], '1D')).toBeNull()
  })

  it('covers the last day of hourly bars', () => {
    const candles = hourly(100)
    expect(rangeForPreset(candles, '1D')).toEqual({ from: 75, to: 100 })
  })

  it('includes the whole series for All', () => {
    expect(rangeForPreset(hourly(100), 'All')).toEqual({ from: 0, to: 100 })
  })

  it('falls back to the oldest bar when the span predates the data', () => {
    expect(rangeForPreset(hourly(10), '5Y')).toEqual({ from: 0, to: 10 })
  })

  it('starts a year-to-date window at 1 January UTC', () => {
    const candles = hourly(900, Date.UTC(2025, 11, 1))
    const range = rangeForPreset(candles, 'YTD')
    const first = candles[range?.from ?? 0]
    expect(first?.time).toBe(Date.UTC(2026, 0, 1))
  })

  it('never returns an empty window', () => {
    const candles = hourly(1)
    expect(rangeForPreset(candles, '1D')).toEqual({ from: 0, to: 1 })
  })
})

describe('presetLost', () => {
  it('drops a preset once a reload no longer covers it', () => {
    expect(presetLost(hourly(24 * 40), '1M', false)).toBe(false)
    expect(presetLost(hourly(500), '1M', false)).toBe(true)
  })

  it('waits while history is loading or not there yet', () => {
    expect(presetLost(hourly(500), '1M', true)).toBe(false)
    expect(presetLost([], '1M', false)).toBe(false)
  })
})

describe('PRESET_INTERVAL', () => {
  it('keeps every range within a few thousand bars', () => {
    const ms = { '1m': 1, '5m': 5, '30m': 30, '1h': 60, '2h': 120, '1d': 1440, '1w': 10080 } as Record<string, number>
    const days = { '1D': 1, '5D': 5, '1M': 30, '3M': 90, '6M': 180, YTD: 366, '1Y': 365, '5Y': 1826 } as Record<string, number>
    for (const preset of RANGE_PRESETS) {
      if (preset === 'All') continue
      expect(((days[preset] ?? 0) * 1440) / (ms[PRESET_INTERVAL[preset]] ?? 1)).toBeLessThanOrEqual(2200)
    }
  })
})
