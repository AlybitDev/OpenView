export interface CachedFetcherOptions<Input, Value> {
  load: (input: Input) => Promise<Value>
  /** Stable cache key for an input; equal keys share one entry. */
  keyOf: (input: Input) => string
  ttlMs: (input: Input) => number
  /** Entries kept before the oldest is dropped. */
  maxEntries?: number
  now?: () => number
}

interface Entry<Value> {
  value: Value
  expires: number
}

/**
 * TTL cache with single-flight loading: concurrent requests for the same key
 * share one upstream call, failures are not cached, and the map is bounded.
 */
export function createCachedFetcher<Input, Value>(
  options: CachedFetcherOptions<Input, Value>,
): (input: Input) => Promise<Value> {
  const { load, keyOf, ttlMs, maxEntries = 256, now = Date.now } = options
  const entries = new Map<string, Entry<Value>>()
  const inFlight = new Map<string, Promise<Value>>()

  return (input: Input): Promise<Value> => {
    const key = keyOf(input)

    const cached = entries.get(key)
    if (cached && cached.expires > now()) return Promise.resolve(cached.value)

    const pending = inFlight.get(key)
    if (pending) return pending

    const promise = load(input)
      .then((value) => {
        entries.set(key, { value, expires: now() + ttlMs(input) })
        while (entries.size > maxEntries) {
          const oldest = entries.keys().next()
          if (oldest.done) break
          entries.delete(oldest.value)
        }
        return value
      })
      .finally(() => {
        inFlight.delete(key)
      })

    inFlight.set(key, promise)
    return promise
  }
}
