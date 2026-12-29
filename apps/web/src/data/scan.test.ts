import { describe, expect, it } from 'vitest'
import { createDrawingStore } from './drawingStore'
import { recordingStore, type Change } from './agentUndo'
import { drawScan, runScan, scanMarket } from './scan'
import { createScanStore, dayOf, scanDue, scheduleDaily } from './scanStore'

const bars = (closes: number[], volume = (_i: number) => 10) =>
  closes.map((close, i) => ({ time: i * 3_600_000, open: close, high: close + 1, low: close - 1, close, volume: volume(i) }))

/** A gentle up-and-down that triggers nothing by itself. */
const calm = Array.from({ length: 100 }, (_, i) => 100 + Math.sin(i / 4) * 5)

describe('scanning a market', () => {
  it('flags a breakout on heavy volume', () => {
    const result = scanMarket(
      'BTCUSDT',
      bars([...calm, 112, 114], (i) => (i === calm.length ? 100 : 10)),
    )
    expect(result?.reasons).toContain('Broke above its 50-bar high')
    expect(result?.reasons).toContain('Volume 10.0× normal')
    expect(result?.support).toBeLessThan(114)
  })

  it('says nothing about too little history', () => {
    expect(scanMarket('BTCUSDT', bars([1, 2, 3]))).toBeNull()
  })

  it('lists what is worth a look and names what could not be read', async () => {
    const scan = await runScan(['UP', 'QUIET', 'BROKEN'], '1h', (symbol) => {
      if (symbol === 'BROKEN') return Promise.reject(new Error('no'))
      return Promise.resolve(bars(symbol === 'UP' ? [...calm, 112, 114] : calm))
    })
    expect(scan.results.map((result) => result.symbol)).toContain('UP')
    expect(scan.failed).toEqual(['BROKEN'])
    expect(scan.scanned).toBe(2)
  })

  it('replaces the last scan’s lines and leaves other drawings', () => {
    const store = createDrawingStore(null)
    const result = { symbol: 'BTCUSDT', price: 100, change: 0, score: 2, reasons: [], support: 90, resistance: 110 }
    const scan = { time: 1, interval: '1h' as const, scanned: 1, results: [result], failed: [] }
    drawScan(store, scan)
    drawScan(store, { ...scan, results: [{ ...result, support: 95 }] })
    expect(store.get('BTCUSDT').map((drawing) => drawing.points[0]?.price)).toEqual([95, 110])
    drawScan(store, { ...scan, results: [], failed: ['BTCUSDT'] })
    expect(store.get('BTCUSDT')).toHaveLength(2)
    drawScan(store, { ...scan, results: [] })
    expect(store.get('BTCUSDT')).toEqual([])
  })
})

describe('a scan the assistant ran', () => {
  it('has its lines noted, so they can be undone', () => {
    const changes: Change[] = []
    const store = recordingStore(createDrawingStore(null), (next) => changes.push(...next))
    const result = { symbol: 'BTCUSDT', price: 100, change: 0, score: 2, reasons: [], support: 90 }
    drawScan(store, { time: 1, interval: '1h', scanned: 1, results: [result], failed: [] })
    expect(changes.map((change) => change.key)).toEqual(['drawing:BTCUSDT:scan-BTCUSDT-support'])
  })
})

describe('the daily schedule', () => {
  const at = (hour: number) => new Date(2026, 11, 29, hour, 0)

  it('runs once a day, from the set time', () => {
    expect(scanDue({ daily: '09:00', ranOn: null }, at(8))).toBe(false)
    expect(scanDue({ daily: '09:00', ranOn: null }, at(15))).toBe(true)
    expect(scanDue({ daily: '09:00', ranOn: dayOf(at(9)) }, at(15))).toBe(false)
    expect(scanDue({ daily: null, ranOn: null }, at(15))).toBe(false)
  })

  it('catches up on a day that was missed, before today’s time', () => {
    const missed = dayOf(new Date(2026, 11, 27))
    expect(scanDue({ daily: '09:00', ranOn: missed }, at(8))).toBe(true)
    expect(scanDue({ daily: '09:00', ranOn: dayOf(new Date(2026, 11, 28)) }, at(8))).toBe(false)
    expect(scanDue(scheduleDaily('09:00', at(8)), at(8))).toBe(false)
    expect(scanDue(scheduleDaily('09:00', at(10)), at(10))).toBe(false)
  })

  it('does not write over what another tab saved', () => {
    const saved = new Map<string, string>()
    const storage = () => ({
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    })
    const [one, two] = [createScanStore(storage), createScanStore(storage)]
    one.update({ daily: '09:00' })
    expect(two.get().daily).toBe('09:00')
    one.update({ daily: null })
    two.update({ interval: '4h' })
    expect(one.get()).toMatchObject({ daily: null, interval: '4h' })
  })
})
