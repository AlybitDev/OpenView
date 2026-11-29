import type { Candle, Interval } from '@openview/shared'
import { useCallback, useEffect, useState } from 'react'
import { describeError, fetchCandles } from '../data/api.ts'
import { applyCandle, parseLiveCandle } from '../data/liveCandles.ts'

export interface UseCandlesOptions {
  symbol: string
  interval: Interval
  limit?: number
}

export interface CandlesState {
  candles: Candle[]
  loading: boolean
  error: string | null
  /** State of the live SSE connection, for the chart header badge. */
  stream: StreamStatus
  reload: () => void
}

/** `connecting` covers both the first connect and EventSource's own retries. */
export type StreamStatus = 'connecting' | 'live' | 'offline'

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

  const requestKey = `${symbol}|${interval}|${limit}|${requestNonce}`
  const isCurrent = result.key === requestKey
  // A new request is connecting until its own stream says otherwise; no effect
  // has to reset this, which avoids a render on every key change.
  const stream: StreamStatus = streamState.key === requestKey ? streamState.status : 'connecting'

  const reload = useCallback(() => setRequestNonce((value) => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()

    let source: EventSource | null = null

    fetchCandles({ symbol, interval, limit, signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, candles: response.candles, error: null })
        source = openLiveStream(
          symbol,
          interval,
          (candle) => {
            setResult((current) =>
              current.key === requestKey
                ? { ...current, candles: applyCandle(current.candles, candle) }
                : current,
            )
          },
          () => setRequestNonce((value) => value + 1),
          (status) => setStreamState({ key: requestKey, status }),
        )
        if (!source) setStreamState({ key: requestKey, status: 'offline' })
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setResult({ key: requestKey, candles: EMPTY, error: describeError(reason) })
        setStreamState({ key: requestKey, status: 'offline' })
      })

    return () => {
      controller.abort()
      source?.close()
    }
  }, [requestKey, symbol, interval, limit])

  return {
    candles: isCurrent ? result.candles : EMPTY,
    loading: !isCurrent,
    error: isCurrent ? result.error : null,
    stream,
    reload,
  }
}

/**
 * Subscribes to `/api/stream` for live candle updates. Returns null when
 * `EventSource` is unavailable (tests, older runtimes) or the stream cannot be
 * created; the chart still works, just without live ticks.
 */
function openLiveStream(
  symbol: string,
  interval: string,
  onCandle: (candle: Candle) => void,
  onResync: () => void,
  onStatus: (status: StreamStatus) => void,
): EventSource | null {
  if (typeof EventSource === 'undefined') return null

  try {
    const source = new EventSource(
      `/api/stream?symbol=${encodeURIComponent(symbol)}&interval=${encodeURIComponent(interval)}`,
    )
    source.onmessage = (event: MessageEvent<string>) => {
      const candle = parseLiveCandle(event.data)
      if (candle) onCandle(candle)
    }
    // The upstream reconnected: candles may have been missed, so reload history.
    source.addEventListener('resync', onResync)

    // EventSource also reconnects on its own (server restart, stalled client);
    // the first open is the initial connection, later ones mean a gap.
    let opened = false
    source.onopen = () => {
      onStatus('live')
      if (opened) onResync()
      opened = true
    }
    source.onerror = () => onStatus('offline')
    return source
  } catch {
    return null
  }
}
