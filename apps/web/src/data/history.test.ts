import type { Candle } from '@openview/shared'
import { describe, expect, it } from 'vitest'
import { fetchOlderCandles, mergeOlderCandles } from './history.ts'

const HOUR = 60 * 60 * 1000
const START = Date.UTC(2026, 10, 1)

function candle(time: number, close = 100): Candle {
  return { time, open: close, high: close, low: close, close, volume: 1 }
}

function hourly(count: number, start = START): Candle[] {
  return Array.from({ length: count }, (_, index) => candle(start + index * HOUR))
}

describe('mergeOlderCandles', () => {
  it('prepends history and keeps the series ascending', () => {
    const older = hourly(3)
    const current = hourly(2, START + 3 * HOUR)
    expect(mergeOlderCandles(older, current).map((entry) => entry.time)).toEqual([
      ...older.map((entry) => entry.time),
      ...current.map((entry) => entry.time),
    ])
  })

  it('lets the current series win an overlap', () => {
    const older = [candle(START, 1), candle(START + HOUR, 1)]
    const current = [candle(START + HOUR, 2)]
    const merged = mergeOlderCandles(older, current)
    expect(merged).toHaveLength(2)
    expect(merged[1]?.close).toBe(2)
  })

  it('returns a copy when there is no older history', () => {
    const current = hourly(2)
    const merged = mergeOlderCandles([], current)
    expect(merged).toEqual(current)
    expect(merged).not.toBe(current)
  })
})

describe('fetchOlderCandles', () => {
  it('stops once the cutoff is covered', async () => {
    const all = hourly(10)
    const requested: number[] = []
    const older = await fetchOlderCandles({
      oldestTime: all[3]?.time ?? START,
      cutoff: all[0]?.time ?? START,
      fetchPage: (endTime) => {
        requested.push(endTime)
        return Promise.resolve(all.filter((entry) => entry.time <= endTime).slice(-3))
      },
      maxPages: 10,
    })

    expect(older.map((entry) => entry.time)).toEqual(
      all.slice(0, 3).map((entry) => entry.time),
    )
    expect(requested).toEqual([(all[3]?.time ?? START) - 1])
  })

  it('honours the page budget', async () => {
    const all = hourly(20)
    const older = await fetchOlderCandles({
      oldestTime: all[19]?.time ?? START,
      cutoff: START,
      fetchPage: (endTime) =>
        Promise.resolve(all.filter((entry) => entry.time <= endTime).slice(-2)),
      maxPages: 3,
    })
    expect(older).toHaveLength(6)
  })

  it('stops when the exchange has no more history', async () => {
    const older = await fetchOlderCandles({
      oldestTime: START,
      cutoff: START - 10 * HOUR,
      fetchPage: () => Promise.resolve([]),
    })
    expect(older).toEqual([])
  })

  it('keeps pages that arrived before a later page failed', async () => {
    const all = hourly(20)
    let calls = 0
    const older = await fetchOlderCandles({
      oldestTime: all[19]?.time ?? START,
      cutoff: START,
      fetchPage: (endTime) => {
        calls += 1
        if (calls === 2) return Promise.reject(new Error('upstream'))
        return Promise.resolve(all.filter((entry) => entry.time <= endTime).slice(-2))
      },
      maxPages: 5,
    })
    expect(older).toHaveLength(2)
  })

  it('does not trust a page that arrives out of order', async () => {
    const all = hourly(6)
    const older = await fetchOlderCandles({
      oldestTime: all[5]?.time ?? START,
      cutoff: START,
      fetchPage: () => Promise.resolve([...all].reverse()),
      maxPages: 2,
    })
    expect(older.map((entry) => entry.time)).toEqual(all.map((entry) => entry.time))
  })
})
