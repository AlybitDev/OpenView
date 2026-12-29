/** Looks over every followed market for the few that are doing something. */
import { findLevels, type Candle, type Interval } from '@openview/shared'
import { newDrawing } from '../chart/drawing/registry'
import { atr, ema, lastValue, rsi } from '../chart/indicators'
import { formatAdaptive } from '../lib/format'
import type { DrawingStore } from './drawingStore'

export interface ScanResult {
  symbol: string
  price: number
  /** Percent over the last 24 bars. */
  change: number
  score: number
  reasons: string[]
  support?: number
  resistance?: number
}

export interface Scan {
  time: number
  interval: Interval
  /** How many markets were read. */
  scanned: number
  results: ScanResult[]
  failed: string[]
}

export const SCAN_BARS = 200
/** Below this a market is left off the list. */
const WORTH_A_LOOK = 2

export function scanMarket(symbol: string, candles: readonly Candle[]): ScanResult | null {
  const last = candles.at(-1)
  // The newest bar is still forming, so what needs a whole bar uses those before.
  const closed = candles.slice(0, -1)
  const bar = closed.at(-1)
  if (!last || !bar || closed.length < 60) return null
  const closes = candles.map((candle) => candle.close)
  const price = last.close
  const reasons: string[] = []
  let score = 0
  const note = (reason: string, points: number) => {
    reasons.push(reason)
    score += points
  }

  const strength = lastValue(rsi(closes))
  if (strength !== null && strength <= 30) note(`Oversold (RSI ${Math.round(strength)})`, 2)
  if (strength !== null && strength >= 70) note(`Overbought (RSI ${Math.round(strength)})`, 2)

  const levels = findLevels(closed, 12)
  const support = levels.filter((level) => level.price < price).sort((a, b) => b.price - a.price)[0]?.price
  const resistance = levels.filter((level) => level.price >= price).sort((a, b) => a.price - b.price)[0]?.price

  const before = candles.slice(-51, -1)
  const range = lastValue(atr(closed)) ?? 0
  if (price > Math.max(...before.map((candle) => candle.high))) note('Broke above its 50-bar high', 3)
  else if (price < Math.min(...before.map((candle) => candle.low))) note('Broke below its 50-bar low', 3)
  else {
    // Price is always near some swing; only a level tested repeatedly is news.
    const tested = levels.find((level) => level.touches >= 3 && Math.abs(price - level.price) <= range / 4)
    if (tested) {
      const side = tested.price < price ? 'support' : 'resistance'
      note(`At ${side} ${formatAdaptive(tested.price)} (${tested.touches} touches)`, 2)
    }
  }

  const usual = closed.slice(-21, -1).reduce((total, candle) => total + candle.volume, 0) / 20
  if (usual > 0 && bar.volume >= usual * 2.5) note(`Volume ${(bar.volume / usual).toFixed(1)}× normal`, 2)

  const fast = ema(closes, 20)
  const slow = ema(closes, 50)
  const gap = (back: number) => (fast.at(-back) ?? 0) - (slow.at(-back) ?? 0)
  if (gap(1) > 0 && gap(4) <= 0) note('20 EMA crossed above the 50', 2)
  if (gap(1) < 0 && gap(4) >= 0) note('20 EMA crossed below the 50', 2)

  const then = candles.at(-25)?.close ?? price
  return {
    symbol,
    price,
    change: ((price - then) / then) * 100,
    score,
    reasons,
    ...(support === undefined ? {} : { support }),
    ...(resistance === undefined ? {} : { resistance }),
  }
}

export async function runScan(
  symbols: readonly string[],
  interval: Interval,
  load: (symbol: string, interval: Interval) => Promise<readonly Candle[]>,
  now: number = Date.now(),
): Promise<Scan> {
  const outcomes = await Promise.allSettled(
    symbols.map(async (symbol) => scanMarket(symbol, await load(symbol, interval))),
  )
  const failed = symbols.filter((_, i) => outcomes[i]?.status === 'rejected')
  const results = outcomes
    .flatMap((outcome) => (outcome.status === 'fulfilled' && outcome.value ? [outcome.value] : []))
    .filter((result) => result.score >= WORTH_A_LOOK)
    .sort((a, b) => b.score - a.score || Math.abs(b.change) - Math.abs(a.change))
  return { time: now, interval, scanned: symbols.length - failed.length, results, failed }
}

const PREFIX = 'scan-'

/** Draws each listed market's nearest levels, in place of the last scan's. */
export function drawScan(store: Pick<DrawingStore, 'get' | 'commit' | 'symbols'>, scan: Scan): void {
  const listed = new Map(scan.results.map((result) => [result.symbol, result]))
  for (const symbol of new Set([...store.symbols(), ...listed.keys()])) {
    // A market that could not be read, as when offline, keeps its lines.
    if (scan.failed.includes(symbol)) continue
    const current = store.get(symbol)
    // Locked lines are the user's to keep.
    const kept = current.filter((drawing) => !drawing.id.startsWith(PREFIX) || drawing.locked)
    const result = listed.get(symbol)
    const lines = (
      [
        ['support', result?.support, '#26a69a'],
        ['resistance', result?.resistance, '#ef5350'],
      ] as const
    ).flatMap(([kind, price, color]) => {
      const id = `${PREFIX}${symbol}-${kind}`
      if (price === undefined || kept.some((drawing) => drawing.id === id)) return []
      const text = `${kind === 'support' ? 'Support' : 'Resistance'} ${formatAdaptive(price)}`
      return [{ ...newDrawing('horizontal', [{ time: scan.time, price }], id), color, text, agent: true }]
    })
    if (lines.length === 0 && kept.length === current.length) continue
    store.commit(symbol, [...kept, ...lines])
  }
}
