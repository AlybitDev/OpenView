import { useEffect, useState } from 'react'
import { fetchCandles } from '../data/api'
import { quoteFromCandles, type Quote } from '../data/quotes'

export interface WatchlistQuotesState {
  quotes: Record<string, Quote>
  loading: boolean
}

/**
 * Daily quotes for the watchlist. One small request per symbol, served from the
 * server's 15s cache, refreshed on an interval. A failed symbol keeps its last
 * quote instead of blanking the row.
 */
export function useWatchlistQuotes(
  symbols: readonly string[],
  refreshMs = 60_000,
): WatchlistQuotesState {
  const symbolsKey = symbols.join(',')
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})
  const [loadedKey, setLoadedKey] = useState<string | null>(null)

  useEffect(() => {
    const list = symbolsKey ? symbolsKey.split(',') : []
    const controller = new AbortController()
    let disposed = false

    async function load(first: boolean) {
      const results = await Promise.allSettled(
        list.map((symbol) =>
          fetchCandles({
            symbol,
            interval: '1d',
            limit: 31,
            signal: controller.signal,
          }),
        ),
      )
      if (disposed || controller.signal.aborted) return

      setQuotes((current) => {
        const next = { ...current }
        for (const result of results) {
          if (result.status !== 'fulfilled') continue
          const quote = quoteFromCandles(result.value.symbol, result.value.candles)
          if (quote) next[quote.symbol] = quote
        }
        return next
      })
      if (first) setLoadedKey(symbolsKey)
    }

    void load(true)
    const timer = window.setInterval(() => void load(false), refreshMs)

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
