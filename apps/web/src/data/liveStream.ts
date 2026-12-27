/**
 * Every chart shares one server-sent event connection. A browser allows only six
 * per site over HTTP/1.1, so one connection per chart would leave none for
 * anything else once a few charts are open.
 */
import type { Candle } from '@openview/shared'
import { parseLiveCandle } from './liveCandles.ts'

/** `connecting` covers both the first connect and EventSource's own retries. */
export type StreamStatus = 'connecting' | 'live' | 'offline'

export interface LiveListener {
  onCandle(candle: Candle): void
  /** Candles may have been missed: history should be loaded again. */
  onResync(): void
  onStatus(status: StreamStatus): void
}

interface Subscriber extends LiveListener {
  key: string
  live: boolean
  /** Was live, then lost the connection. */
  missed: boolean
}

interface Connection {
  source: EventSource
  keys: Set<string>
  open: boolean
}

const subscribers = new Set<Subscriber>()
let current: Connection | null = null
let next: Connection | null = null
let scheduled = false

const wantedKeys = () => new Set([...subscribers].map((subscriber) => subscriber.key))
const sameKeys = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((key) => b.has(key))

function markLive(subscriber: Subscriber): void {
  subscriber.live = true
  subscriber.onStatus('live')
  if (subscriber.missed) {
    subscriber.missed = false
    subscriber.onResync()
  }
}

function each(key: unknown, run: (subscriber: Subscriber) => void): void {
  for (const subscriber of subscribers) if (subscriber.key === key) run(subscriber)
}

function parse(data: string): { key?: unknown; candle?: unknown } {
  try {
    return (JSON.parse(data) ?? {}) as { key?: unknown; candle?: unknown }
  } catch {
    return {}
  }
}

function connect(keys: Set<string>): Connection {
  const query = [...keys].map(encodeURIComponent).join(',')
  const connection: Connection = { source: new EventSource(`/api/stream?streams=${query}`), keys, open: false }
  const { source } = connection

  source.onopen = () => {
    connection.open = true
    // The old connection is closed only now, so a change of charts loses no ticks.
    if (next === connection) {
      current?.source.close()
      current = connection
      next = null
    }
    for (const subscriber of subscribers) if (keys.has(subscriber.key)) markLive(subscriber)
  }
  source.onerror = () => {
    connection.open = false
    for (const subscriber of subscribers) {
      if (!keys.has(subscriber.key)) continue
      // During a swap the other connection may still be delivering this market.
      const served = [current, next].some((other) => other?.open && other.keys.has(subscriber.key))
      if (served) continue
      subscriber.missed ||= subscriber.live
      subscriber.live = false
      subscriber.onStatus('offline')
    }
  }
  source.onmessage = (event: MessageEvent<string>) => {
    const { key, candle } = parse(event.data)
    const parsed = parseLiveCandle(JSON.stringify(candle ?? null))
    if (parsed) each(key, (subscriber) => subscriber.onCandle(parsed))
  }
  // The upstream reconnected for one market.
  source.addEventListener('resync', (event) => {
    each(parse((event as MessageEvent<string>).data).key, (subscriber) => subscriber.onResync())
  })
  return connection
}

/** Brings the connection in line with what the charts want now. */
function update(): void {
  scheduled = false
  const keys = wantedKeys()
  const newest = next ?? current
  if (newest && sameKeys(newest.keys, keys)) return

  next?.source.close()
  next = null
  if (keys.size === 0) {
    current?.source.close()
    current = null
    return
  }
  if (current) next = connect(keys)
  else current = connect(keys)
}

function schedule(): void {
  if (scheduled) return
  scheduled = true
  // Several charts change together; reconnect once for all of them.
  queueMicrotask(update)
}

/** Returns the unsubscribe function, or null where live updates are unavailable. */
export function subscribeLive(symbol: string, interval: string, listener: LiveListener): (() => void) | null {
  if (typeof EventSource === 'undefined') return null

  const subscriber: Subscriber = { ...listener, key: `${symbol}:${interval}`, live: false, missed: false }
  subscribers.add(subscriber)
  if (current?.open && current.keys.has(subscriber.key)) markLive(subscriber)
  schedule()
  return () => {
    subscribers.delete(subscriber)
    schedule()
  }
}
