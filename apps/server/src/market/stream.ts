import type { Candle, Interval } from '@openview/shared'

export interface StreamKey {
  symbol: string
  interval: Interval
}

export interface LiveCandle extends Candle {
  /** true when the exchange has closed this interval. */
  closed: boolean
}

export interface SocketHandlers {
  onMessage: (payload: string) => void
  onClose: () => void
}

export interface SocketLike {
  close(): void
}

export type SocketFactory = (url: string, handlers: SocketHandlers) => SocketLike

export interface CandleStreamHubOptions {
  createSocket: SocketFactory
  streamUrl: (key: StreamKey) => string
  reconnectDelayMs?: number
  setTimeoutFn?: (callback: () => void, ms: number) => unknown
  clearTimeoutFn?: (handle: unknown) => void
}

/** Either a live candle, or a heads-up that the upstream reconnected and
 *  candles may have been missed while it was down. */
export type StreamEvent =
  | { type: 'candle'; candle: LiveCandle }
  | { type: 'resync' }

export interface Subscription {
  close(): void
}

export interface CandleStreamHub {
  subscribe(key: StreamKey, listener: (event: StreamEvent) => void): Subscription
  /** Open upstream connections; one per active symbol+interval. */
  upstreamCount(): number
  /** Close every upstream socket (shutdown, tests). */
  shutdown(): void
}

interface Stream {
  key: StreamKey
  socket: SocketLike | null
  listeners: Set<(event: StreamEvent) => void>
  reconnect: unknown | null
}

export function streamKeyId(key: StreamKey): string {
  return `${key.symbol}|${key.interval}`
}

/**
 * One upstream socket per symbol+interval, fanned out to any number of local
 * subscribers. The socket closes when the last subscriber leaves, and reconnects
 * with a fixed delay while anyone is still listening.
 */
export function createCandleStreamHub(options: CandleStreamHubOptions): CandleStreamHub {
  const { createSocket, streamUrl, reconnectDelayMs = 2_000 } = options
  const setTimeoutFn =
    options.setTimeoutFn ?? ((callback: () => void, ms: number) => setTimeout(callback, ms))
  const clearTimeoutFn =
    options.clearTimeoutFn ??
    ((handle: unknown) => {
      clearTimeout(handle as ReturnType<typeof setTimeout>)
    })

  const streams = new Map<string, Stream>()

  function connect(stream: Stream, isReconnect = false): void {
    if (isReconnect) {
      for (const listener of stream.listeners) listener({ type: 'resync' })
      // A resync write can drop a stalled client; do not open a socket nobody reads.
      if (stream.listeners.size === 0) return
    }

    stream.socket = createSocket(streamUrl(stream.key), {
      onMessage(payload) {
        const candle = parseKline(payload)
        if (!candle) return
        for (const listener of stream.listeners) listener({ type: 'candle', candle })
      },
      onClose() {
        stream.socket = null
        if (stream.listeners.size === 0) return
        stream.reconnect = setTimeoutFn(() => {
          stream.reconnect = null
          if (stream.listeners.size > 0) connect(stream, true)
        }, reconnectDelayMs)
      },
    })
  }

  return {
    subscribe(key, listener) {
      const id = streamKeyId(key)
      let stream = streams.get(id)

      if (!stream) {
        stream = { key, socket: null, listeners: new Set(), reconnect: null }
        streams.set(id, stream)
        connect(stream)
      }
      stream.listeners.add(listener)
      const current = stream

      return {
        close() {
          current.listeners.delete(listener)
          if (current.listeners.size > 0) return

          if (current.reconnect !== null) {
            clearTimeoutFn(current.reconnect)
            current.reconnect = null
          }
          current.socket?.close()
          current.socket = null
          if (streams.get(id) === current) streams.delete(id)
        },
      }
    },

    upstreamCount() {
      return streams.size
    },

    shutdown() {
      for (const stream of streams.values()) {
        // Drop listeners first: closing the socket fires onClose, which would
        // otherwise schedule a reconnect we no longer track.
        stream.listeners.clear()
        if (stream.reconnect !== null) clearTimeoutFn(stream.reconnect)
        stream.socket?.close()
      }
      streams.clear()
    },
  }
}

/** Binance combined kline payload: `{ e: 'kline', k: { t, o, h, l, c, v, x } }`. */
export function parseKline(payload: string): LiveCandle | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    return null
  }

  if (typeof parsed !== 'object' || parsed === null) return null
  const k = (parsed as { k?: unknown }).k
  if (typeof k !== 'object' || k === null) return null

  const stream = k as Record<string, unknown>
  const values = [stream.t, stream.o, stream.h, stream.l, stream.c, stream.v].map(toNumber)
  if (values.some((value) => value === null)) return null

  const [time, open, high, low, close, volume] = values
  if (time == null || open == null || high == null || low == null || close == null || volume == null) {
    return null
  }

  return { time, open, high, low, close, volume, closed: stream.x === true }
}

export function binanceStreamUrl(
  key: StreamKey,
  baseUrl = 'wss://stream.binance.com:9443',
): string {
  return `${baseUrl.replace(/\/+$/, '')}/ws/${key.symbol.toLowerCase()}@kline_${key.interval}`
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed === '') return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}
