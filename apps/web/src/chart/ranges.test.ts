import type { Candle } from '@openview/shared'
import { describe, expect, it } from 'vitest'
import { rangeForPreset } from './ranges.ts'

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
