import type { Interval } from '@openview/shared'
import { fetchCandles } from './api'
import { drawingStore } from './drawingStore'
import { drawScan, runScan, SCAN_BARS, type Scan } from './scan'
import { scanStore } from './scanStore'

/** Scans, draws the levels and keeps the result. */
export async function scanWatchlist(symbols: readonly string[], interval: Interval): Promise<Scan> {
  const scan = await runScan(symbols, interval, async (symbol, bars) => {
    const response = await fetchCandles({ symbol, interval: bars, limit: SCAN_BARS })
    return response.candles
  })
  drawScan(drawingStore, scan)
  scanStore.update({ interval, last: scan })
  return scan
}
