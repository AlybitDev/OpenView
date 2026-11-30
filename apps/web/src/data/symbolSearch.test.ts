import { describe, expect, it } from 'vitest'
import {
  loadRecentSymbols,
  pushRecentSymbol,
  saveRecentSymbols,
  searchSymbols,
  symbolEntry,
  SYMBOL_CATALOGUE,
  type StorageLike,
} from './symbolSearch.ts'

function memoryStorage(seed: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

describe('symbol catalogue', () => {
  it('lists every entry as a USDT pair with a name', () => {
    for (const entry of SYMBOL_CATALOGUE) {
      expect(entry.symbol).toBe(`${entry.base}USDT`)
      expect(entry.name.length).toBeGreaterThan(0)
      expect(entry.quote).toBe('USDT')
    }
  })

  it('has no duplicate symbols', () => {
    const symbols = SYMBOL_CATALOGUE.map((entry) => entry.symbol)
    expect(new Set(symbols).size).toBe(symbols.length)
  })
})

describe('searchSymbols', () => {
  it('returns the whole catalogue for an empty query', () => {
    expect(searchSymbols('')).toHaveLength(SYMBOL_CATALOGUE.length)
  })

  it('matches tickers and names, case insensitively', () => {
    expect(searchSymbols('btc')[0]?.symbol).toBe('BTCUSDT')
    expect(searchSymbols('  BITCOIN ')[0]?.symbol).toBe('BTCUSDT')
    expect(searchSymbols('solana')[0]?.symbol).toBe('SOLUSDT')
  })

  it('finds stablecoins by their human names', () => {
    expect(searchSymbols('usd coin')[0]?.symbol).toBe('USDCUSDT')
    expect(searchSymbols('trueusd')[0]?.symbol).toBe('TUSDUSDT')
    expect(searchSymbols('first digital')[0]?.symbol).toBe('FDUSDUSDT')
  })

  it('narrows to one category', () => {
    const defi = searchSymbols('', 'defi')
    expect(defi.length).toBeGreaterThan(0)
    expect(defi.every((entry) => entry.category === 'defi')).toBe(true)

    const meme = searchSymbols('', 'meme').map((entry) => entry.base)
    expect(meme).toContain('DOGE')
    expect(meme).not.toContain('BTC')
  })

  it('returns nothing for an unknown query', () => {
    expect(searchSymbols('zzzz')).toEqual([])
  })
})

describe('symbolEntry', () => {
  it('adds catalogue categories to known pairs', () => {
    expect(symbolEntry('btcusdt')).toMatchObject({
      symbol: 'BTCUSDT',
      base: 'BTC',
      name: 'Bitcoin',
      category: 'majors',
    })
  })

  it('still describes a pair outside the catalogue', () => {
    expect(symbolEntry('FOOUSDT')).toMatchObject({
      symbol: 'FOOUSDT',
      base: 'FOO',
      name: 'FOO',
      category: 'other',
    })
  })
})

describe('recent symbols', () => {
  it('moves a symbol to the front and de-duplicates', () => {
    expect(pushRecentSymbol(['ETHUSDT', 'BTCUSDT'], 'btcusdt')).toEqual([
      'BTCUSDT',
      'ETHUSDT',
    ])
  })

  it('caps the list', () => {
    const list = Array.from({ length: 10 }, (_, index) => `S${index}USDT`)
    expect(pushRecentSymbol(list, 'NEWUSDT', 3)).toEqual(['NEWUSDT', 'S0USDT', 'S1USDT'])
  })

  it('ignores an empty symbol', () => {
    expect(pushRecentSymbol(['BTCUSDT'], '  ')).toEqual(['BTCUSDT'])
  })

  it('round-trips and sanitises storage', () => {
    const storage = memoryStorage()
    saveRecentSymbols(storage, ['BTCUSDT', 'ETHUSDT'])
    expect(loadRecentSymbols(storage)).toEqual(['BTCUSDT', 'ETHUSDT'])

    const dirty = memoryStorage({
      'openview:recent-symbols': JSON.stringify(['SOLUSDT', 4, null, '']),
    })
    expect(loadRecentSymbols(dirty)).toEqual(['SOLUSDT'])
    expect(loadRecentSymbols(memoryStorage({ 'openview:recent-symbols': '{' }))).toEqual([])
    expect(loadRecentSymbols(memoryStorage({ 'openview:recent-symbols': '{}' }))).toEqual([])
  })
})
