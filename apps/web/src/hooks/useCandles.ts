import type { Candle, Interval } from '@openview/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { describeError, fetchCandles } from '../data/api.ts'
import { fetchOlderCandles, HISTORY_PAGE_SIZE, mergeOlderCandles } from '../data/history.ts'
import { applyCandle } from '../data/liveCandles.ts'
import { subscribeLive, type StreamStatus } from '../data/liveStream.ts'

export type { StreamStatus } from '../data/liveStream.ts'

export interface UseCandlesOptions {
  symbol: string
  interval: Interval
  limit?: number
}

export interface HistoryLoad {
  candles: Candle[]
  /** True when a newer request or range command abandoned this load. */
  aborted: boolean
}

export interface CandlesState {
  candles: Candle[]
  loading: boolean
  /** Older pages are being fetched to satisfy a range preset. */
  loadingHistory: boolean
  error: string | null
  /** State of the live SSE connection, for the chart header badge. */
  stream: StreamStatus
  /** Loads enough older history to cover `cutoff`; resolves to the new series. */
  loadOlderUntil: (cutoff: number) => Promise<HistoryLoad>
  /** Abandons an in-flight history load, e.g. when a newer range wins. */
  cancelHistory: () => void
  reload: () => void
}

interface Result {
  /** Request this result belongs to; anything else means a request is in flight. */
  key: string
  candles: Candle[]
  error: string | null
}

/** Stable empty series so consumers do not see a new array identity every render. */
const EMPTY: Candle[] = []

/**
 * Loads candles for a symbol/interval, aborting the in-flight request when the
 * inputs change. The server owns the exchange; this hook owns UI state only.
 *
 * A completed result only counts for the request that produced it, so switching
 * symbol/interval never shows the previous market as if it were the new one.
 */
export function useCandles({ symbol, interval, limit = 500 }: UseCandlesOptions): CandlesState {
  const [requestNonce, setRequestNonce] = useState(0)
  const [result, setResult] = useState<Result>({ key: '', candles: EMPTY, error: null })
  const [streamState, setStreamState] = useState<{ key: string; status: StreamStatus }>({
    key: '',
    status: 'connecting',
  })
  const [loadingHistory, setLoadingHistory] = useState(false)
  const candlesRef = useRef<Candle[]>(EMPTY)
  const historyAbortRef = useRef<AbortController | null>(null)

  const requestKey = `${symbol}|${interval}|${limit}|${requestNonce}`
  const requestKeyRef = useRef(requestKey)
  useEffect(() => {
    requestKeyRef.current = requestKey
  }, [requestKey])
  const isCurrent = result.key === requestKey
  // A new request is connecting until its own stream says otherwise; no effect
  // has to reset this, which avoids a render on every key change.
  const stream: StreamStatus = streamState.key === requestKey ? streamState.status : 'connecting'

  const reload = useCallback(() => setRequestNonce((value) => value + 1), [])

  const cancelHistory = useCallback(() => {
    historyAbortRef.current?.abort()
    historyAbortRef.current = null
    setLoadingHistory(false)
  }, [])

  // Range presets read the series through a ref so a live tick does not
  // restart an in-flight history load.
  useEffect(() => {
    candlesRef.current = isCurrent ? result.candles : EMPTY
  }, [isCurrent, result.candles])

  const loadOlderUntil = useCallback(
    async (cutoff: number): Promise<HistoryLoad> => {
      const oldest = candlesRef.current[0]
      if (!oldest || oldest.time <= cutoff) {
        return { candles: candlesRef.current, aborted: false }
      }

      const key = requestKeyRef.current
      const controller = new AbortController()
      historyAbortRef.current?.abort()
      historyAbortRef.current = controller
      setLoadingHistory(true)

      try {
        const older = await fetchOlderCandles({
          oldestTime: oldest.time,
          cutoff,
          fetchPage: async (endTime) => {
            const response = await fetchCandles({
              symbol,
              interval,
              limit: HISTORY_PAGE_SIZE,
              endTime,
              signal: controller.signal,
            })
            return response.candles
          },
        })
        if (controller.signal.aborted || requestKeyRef.current !== key) {
          return { candles: candlesRef.current, aborted: true }
        }
        if (older.length === 0) {
          return { candles: candlesRef.current, aborted: false }
        }

        const merged = mergeOlderCandles(older, candlesRef.current)
        candlesRef.current = merged
        setResult((currentResult) => {
          if (currentResult.key !== key) return currentResult
          // A live update may be queued ahead of this write. Merge inside the
          // updater against its candles so that tick is not replaced by the
          // snapshot taken before the history request finished.
          const combined = mergeOlderCandles(older, currentResult.candles)
          candlesRef.current = combined
          return { ...currentResult, candles: combined }
        })
        return { candles: merged, aborted: false }
      } catch {
        // Keep the series that is already visible; the preset falls back to
        // covering the history that did load.
        return {
          candles: candlesRef.current,
          aborted: controller.signal.aborted,
        }
      } finally {
        if (historyAbortRef.current === controller) {
          historyAbortRef.current = null
          setLoadingHistory(false)
        }
      }
    },
    [symbol, interval],
  )

  useEffect(() => {
    const controller = new AbortController()

    let unsubscribe: (() => void) | null = null

    fetchCandles({ symbol, interval, limit, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, candles: response.candles, error: null })
        unsubscribe = subscribeLive(symbol, interval, {
          onCandle(candle) {
            setResult((current) =>
              current.key === requestKey
                ? { ...current, candles: applyCandle(current.candles, candle) }
                : current,
            )
          },
          onResync: () => setRequestNonce((value) => value + 1),
          onStatus: (status) => setStreamState({ key: requestKey, status }),
        })
        if (!unsubscribe) setStreamState({ key: requestKey, status: 'offline' })
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, candles: EMPTY, error: describeError(reason) })
        setStreamState({ key: requestKey, status: 'offline' })
      })

    return () => {
      controller.abort()
      unsubscribe?.()
      historyAbortRef.current?.abort()
      historyAbortRef.current = null
      setLoadingHistory(false)
    }
  }, [requestKey, symbol, interval, limit])

  return {
    candles: isCurrent ? result.candles : EMPTY,
    loading: !isCurrent,
    loadingHistory,
    error: isCurrent ? result.error : null,
    stream,
    loadOlderUntil,
    cancelHistory,
    reload,
  }
}
