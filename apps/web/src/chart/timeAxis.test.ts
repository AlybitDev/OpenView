import { describe, expect, it } from 'vitest'
import { formatCrosshairTime, timeTicks } from './timeAxis.ts'

const HOUR = 3_600_000

describe('timeTicks', () => {
  const start = new Date(2026, 11, 30, 0, 0).getTime()
  const at = (index: number) => start + index * HOUR

  it('lands on round hours and names new days and years', () => {
    const labels = timeTicks(1, 72, at, HOUR, 6).map((tick) => tick.label)
    expect(labels.slice(0, 4)).toEqual(['06:00', '12:00', '18:00', '31'])
    expect(labels).toContain('2027')
  })

  it('keeps labels apart across a gap in the candles', () => {
    const MINUTE = 60_000
    const noon = new Date(2026, 11, 5, 12, 4).getTime()
    const resumed = new Date(2026, 11, 5, 14, 59).getTime()
    // One-minute bars up to 12:14, then an outage until 14:59.
    const gapped = (i: number) => (i <= 10 ? noon + i * MINUTE : resumed + (i - 11) * MINUTE)
    const indices = timeTicks(1, 60, gapped, MINUTE, 14).map((tick) => tick.index)
    expect(indices.length).toBeGreaterThan(1)
    expect(indices.slice(1).every((index, i) => index - (indices[i] ?? 0) >= 14)).toBe(true)
  })

  it('switches to months for a wide window', () => {
    const DAY = 24 * HOUR
    const ticks = timeTicks(1, 365, (i) => new Date(2026, 0, 1).getTime() + i * DAY, DAY, 40)
    expect(ticks.map((tick) => tick.label)).toContain('Mar')
    expect(ticks.every((tick) => tick.major)).toBe(true)
  })
})

describe('formatCrosshairTime', () => {
  const time = new Date(2026, 11, 5, 9, 7).getTime()

  it('shows the clock only for intraday bars', () => {
    expect(formatCrosshairTime(time, HOUR)).toBe('5 Dec ’26  09:07')
    expect(formatCrosshairTime(time, 24 * HOUR)).toBe('5 Dec ’26')
  })
})
