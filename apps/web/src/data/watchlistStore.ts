import { describeSymbol } from './symbols'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const STORAGE_KEY = 'openview:watchlist'

/** A small, liquid default set that every Binance spot deployment serves. */
export const DEFAULT_WATCHLIST = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'DOGEUSDT',
  'ADAUSDT',
  'AVAXUSDT',
] as const

/**
 * Uppercases and validates a pair. `describeSymbol` only splits a symbol when it
 * ends in a known quote asset, which is exactly the shape the data adapter
 * accepts; anything else would just produce failed requests.
 */
export function normaliseSymbol(raw: string): string | null {
  const candidate = raw.trim().toUpperCase()
  if (!/^[A-Z0-9]{4,24}$/.test(candidate)) return null
  return describeSymbol(candidate).quote ? candidate : null
}

/** De-duplicates while preserving order and drops anything malformed. */
export function cleanSymbols(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const symbols: string[] = []

  for (const value of values) {
    const symbol = normaliseSymbol(value)
    if (!symbol || seen.has(symbol)) continue
    seen.add(symbol)
    symbols.push(symbol)
  }
  return symbols
}

export interface WatchlistStore {
  load(): string[]
  save(symbols: readonly string[]): void
}

/**
 * The watchlist is user convenience: unreadable storage falls back to the
 * defaults instead of failing the panel.
 */
export function createWatchlistStore(storage: StorageLike): WatchlistStore {
  return {
    load() {
      try {
        const raw = storage.getItem(STORAGE_KEY)
        if (!raw) return [...DEFAULT_WATCHLIST]
        const parsed: unknown = JSON.parse(raw)
        if (!Array.isArray(parsed)) return [...DEFAULT_WATCHLIST]
        const symbols = cleanSymbols(parsed.filter((value): value is string => typeof value === 'string'))
        return symbols.length > 0 ? symbols : [...DEFAULT_WATCHLIST]
      } catch {
        return [...DEFAULT_WATCHLIST]
      }
    },

    save(symbols) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(cleanSymbols(symbols)))
      } catch {
        // Quota or private mode: the panel still works for this session.
      }
    },
  }
}

/** Browser store, or defaults when storage is unavailable. */
export function browserWatchlistStore(): WatchlistStore {
  try {
    return createWatchlistStore(window.localStorage)
  } catch {
    return { load: () => [...DEFAULT_WATCHLIST], save: () => {} }
  }
}
