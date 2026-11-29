import { useEffect, useRef, useState } from 'react'
import { fetchCandles } from '../data/api'
import { quoteFromCandles, type Quote } from '../data/quotes'

export interface WatchlistQuotesState {
  quotes: Record<string, Quote>
  loading: boolean
}

/**
 * Daily quotes for the watchlist. Each symbol publishes as soon as its request
 * settles, so one slow pair does not hold up the rest. A newer refresh
 * invalidates older in-flight batches instead of letting them overwrite fresh
 * prices. A failed symbol keeps its last quote.
 */
export function useWatchlistQuotes(
  symbols: readonly string[],
  refreshMs = 60_000,
): WatchlistQuotesState {
  const symbolsKey = symbols.join(',')
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const runRef = useRef(0)

  useEffect(() => {
    const list = symbolsKey ? symbolsKey.split(',') : []
    const controller = new AbortController()
    let disposed = false
    let initialPending = list.length
    let firstBatch = true

    async function loadBatch() {
      const run = ++runRef.current
      const trackInitial = firstBatch
      firstBatch = false

      await Promise.all(
        list.map(async (symbol) => {
          try {
            const response = await fetchCandles({
              symbol,
              interval: '1d',
              limit: 31,
              signal: controller.signal,
            })
            if (disposed || run !== runRef.current) return

            const quote = quoteFromCandles(response.symbol, response.candles)
            if (quote) setQuotes((current) => ({ ...current, [quote.symbol]: quote }))
          } catch {
            // Keep the previous quote for this symbol.
          } finally {
            if (!disposed && trackInitial) {
              initialPending -= 1
              if (initialPending === 0) setLoadedKey(symbolsKey)
            }
          }
        }),
      )
    }

    void loadBatch()
    const timer = window.setInterval(() => void loadBatch(), refreshMs)

    return () => {
      disposed = true
      controller.abort()
      window.clearInterval(timer)
    }
  }, [symbolsKey, refreshMs])

  return {
    quotes,
    loading: symbolsKey !== '' && loadedKey !== symbolsKey,
  }
}
