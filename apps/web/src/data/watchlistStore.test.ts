import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WATCHLIST,
  cleanSymbols,
  createWatchlistStore,
  normaliseSymbol,
  type StorageLike,
} from './watchlistStore.ts'

function memoryStorage(seed: Record<string, string> = {}): StorageLike & { values: Record<string, string> } {
  const values = { ...seed }
  return {
    values,
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value
    },
    removeItem: (key) => {
      delete values[key]
    },
  }
}

describe('normaliseSymbol', () => {
  it('uppercases a known pair', () => {
    expect(normaliseSymbol(' btcusdt ')).toBe('BTCUSDT')
    expect(normaliseSymbol('ETHBTC')).toBe('ETHBTC')
  })

  it('rejects unknown quotes and junk', () => {
    expect(normaliseSymbol('BTC')).toBeNull()
    expect(normaliseSymbol('BTC-USD')).toBeNull()
    expect(normaliseSymbol('')).toBeNull()
  })
})

describe('cleanSymbols', () => {
  it('dedupes and keeps order', () => {
    expect(cleanSymbols(['btcusdt', 'BTCUSDT', 'ETHUSDT', 'nope'])).toEqual(['BTCUSDT', 'ETHUSDT'])
  })
})

describe('watchlist store', () => {
  it('returns the defaults when empty', () => {
    const store = createWatchlistStore(memoryStorage())
    expect(store.load()).toEqual([...DEFAULT_WATCHLIST])
  })

  it('keeps an explicitly emptied list empty', () => {
    const storage = memoryStorage()
    const store = createWatchlistStore(storage)
    store.save([])
    expect(store.load()).toEqual([])
  })

  it('round-trips a saved list', () => {
    const storage = memoryStorage()
    const store = createWatchlistStore(storage)
    store.save(['btcusdt', 'SOLUSDT', 'BTCUSDT'])
    expect(store.load()).toEqual(['BTCUSDT', 'SOLUSDT'])
  })

  it('ignores malformed JSON and invalid entries', () => {
    expect(createWatchlistStore(memoryStorage({ 'openview:watchlist': 'nope' })).load()).toEqual([
      ...DEFAULT_WATCHLIST,
    ])
    expect(
      createWatchlistStore(memoryStorage({ 'openview:watchlist': '["BTCUSDT","junk"]' })).load(),
    ).toEqual(['BTCUSDT'])
  })

  it('survives a storage that throws', () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {},
    }
    const store = createWatchlistStore(storage)
    expect(store.load()).toEqual([...DEFAULT_WATCHLIST])
    expect(() => store.save(['BTCUSDT'])).not.toThrow()
  })
})
