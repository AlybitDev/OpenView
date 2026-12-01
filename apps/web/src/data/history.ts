import { MAX_CANDLE_LIMIT, type Candle } from '@openview/shared'

/** One history request asks for the server's maximum page size. */
export const HISTORY_PAGE_SIZE = MAX_CANDLE_LIMIT

/**
 * Upper bound on upstream pages fetched for one range preset. A single preset
 * can be centuries long at a one-minute interval; this keeps the action finite
 * while covering multi-month windows at the intervals traders use most.
 */
export const MAX_HISTORY_PAGES = 30

export interface OlderCandlesOptions {
  /** Open time of the oldest candle already loaded. */
  oldestTime: number
  /** Do not fetch pages older than this timestamp. */
  cutoff: number
  /** Fetches one page of candles at or before `endTime`, ascending. */
  fetchPage: (endTime: number) => Promise<readonly Candle[]>
  maxPages?: number
}

/**
 * Fetches candles older than `oldestTime` until `cutoff` is covered, the
 * exchange runs out, or the page budget is spent. Pages are deduplicated and
 * returned oldest-first; nothing already loaded is included.
 */
export async function fetchOlderCandles(options: OlderCandlesOptions): Promise<Candle[]> {
  const { oldestTime, cutoff, fetchPage, maxPages = MAX_HISTORY_PAGES } = options
  const fetched: Candle[] = []
  let endTime = oldestTime - 1

  for (let page = 0; page < maxPages; page += 1) {
    let batch: readonly Candle[]
    try {
      batch = await fetchPage(endTime)
    } catch {
      // Keep the pages that already arrived; a later upstream failure must not
      // throw away usable history.
      break
    }
    if (batch.length === 0) break

    let oldest = Infinity
    for (const candle of batch) {
      fetched.push(candle)
      oldest = Math.min(oldest, candle.time)
    }
    if (oldest <= cutoff) break
    endTime = oldest - 1
  }

  return mergeOlderCandles(fetched, [])
}

/**
 * Prepends older history to the live series. Entries are keyed by open time so
 * an overlapping page cannot double a bar; the current series wins a tie
 * because it carries the freshest OHLC values.
 */
export function mergeOlderCandles(
  older: readonly Candle[],
  current: readonly Candle[],
): Candle[] {
  if (older.length === 0) return [...current]

  const byTime = new Map<number, Candle>()
  for (const candle of older) byTime.set(candle.time, candle)
  for (const candle of current) byTime.set(candle.time, candle)
  return [...byTime.values()].sort((first, second) => first.time - second.time)
}
