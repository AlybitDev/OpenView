import type { Interval } from '@openview/shared'
import { fetchCandles } from './api'
import { drawingStore } from './drawingStore'
import { drawScan, runScan, SCAN_BARS, type Scan } from './scan'
import { scanStore } from './scanStore'

/** Scans, draws the levels and keeps the result. The assistant passes its own view of the drawings. */
export async function scanWatchlist(
  symbols: readonly string[],
  interval: Interval,
  store: Parameters<typeof drawScan>[0] = drawingStore,
): Promise<Scan> {
  const scan = await runScan(symbols, interval, async (symbol, bars) => {
    const response = await fetchCandles({ symbol, interval: bars, limit: SCAN_BARS })
    return response.candles
  })
  drawScan(store, scan)
  // The chosen interval may have changed meanwhile; leave it.
  scanStore.update({ last: scan })
  return scan
}
