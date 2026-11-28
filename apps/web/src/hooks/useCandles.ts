import type { Candle, Interval } from '@openview/shared'
import { useCallback, useEffect, useState } from 'react'
import { describeError, fetchCandles } from '../data/api.ts'

export interface UseCandlesOptions {
  symbol: string
  interval: Interval
  limit?: number
}

export interface CandlesState {
  candles: Candle[]
  loading: boolean
  error: string | null
  reload: () => void
}

interface Result {
  /** Request this result belongs to; anything else means a request is in flight. */
  key: string
  candles: Candle[]
  error: string | null
}

/**
 * Loads candles for a symbol/interval, aborting the in-flight request when the
 * inputs change. The server owns the exchange; this hook owns UI state only.
 *
 * `loading` is derived from the request key rather than set inside the effect,
 * so changing symbol/interval shows a loading state without a cascading render.
 */
export function useCandles({ symbol, interval, limit = 500 }: UseCandlesOptions): CandlesState {
  const [requestNonce, setRequestNonce] = useState(0)
  const [result, setResult] = useState<Result>({ key: '', candles: [], error: null })

  const requestKey = `${symbol}|${interval}|${limit}|${requestNonce}`
  const loading = result.key !== requestKey

  const reload = useCallback(() => setRequestNonce((value) => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()

    fetchCandles({ symbol, interval, limit, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, candles: response.candles, error: null })
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, candles: [], error: describeError(reason) })
      })

    return () => controller.abort()
  }, [requestKey, symbol, interval, limit])

  return { candles: result.candles, loading, error: result.error, reload }
}
