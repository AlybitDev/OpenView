import { describeSymbol } from './symbols'

export type SymbolCategory = 'majors' | 'layer1' | 'defi' | 'meme' | 'stablecoins'
export type SymbolFilter = 'all' | SymbolCategory

export interface SymbolEntry {
  symbol: string
  base: string
  name: string
  quote: string
  category: SymbolCategory | 'other'
}

/** Filter chips, in display order. */
export const SYMBOL_CATEGORIES: readonly { id: SymbolFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'majors', label: 'Majors' },
  { id: 'layer1', label: 'Layer 1' },
  { id: 'defi', label: 'DeFi' },
  { id: 'meme', label: 'Meme' },
  { id: 'stablecoins', label: 'Stablecoins' },
]

/** Curated USDT pairs; the catalogue is for discovery, not a supported list. */
const ASSETS: readonly [base: string, category: SymbolCategory][] = [
  ['BTC', 'majors'],
  ['ETH', 'majors'],
  ['BNB', 'majors'],
  ['SOL', 'layer1'],
  ['ADA', 'layer1'],
  ['AVAX', 'layer1'],
  ['DOT', 'layer1'],
  ['ATOM', 'layer1'],
  ['NEAR', 'layer1'],
  ['APT', 'layer1'],
  ['SUI', 'layer1'],
  ['SEI', 'layer1'],
  ['TIA', 'layer1'],
  ['TON', 'layer1'],
  ['TRX', 'layer1'],
  ['XLM', 'layer1'],
  ['ICP', 'layer1'],
  ['ALGO', 'layer1'],
  ['VET', 'layer1'],
  ['LTC', 'layer1'],
  ['BCH', 'layer1'],
  ['ETC', 'layer1'],
  ['FIL', 'layer1'],
  ['OP', 'layer1'],
  ['ARB', 'layer1'],
  ['MATIC', 'layer1'],
  ['INJ', 'layer1'],
  ['LINK', 'defi'],
  ['UNI', 'defi'],
  ['AAVE', 'defi'],
  ['MKR', 'defi'],
  ['LDO', 'defi'],
  ['CRV', 'defi'],
  ['JUP', 'defi'],
  ['RNDR', 'defi'],
  ['DOGE', 'meme'],
  ['SHIB', 'meme'],
  ['PEPE', 'meme'],
  ['BONK', 'meme'],
  ['WIF', 'meme'],
  ['USDC', 'stablecoins'],
  ['DAI', 'stablecoins'],
  ['TUSD', 'stablecoins'],
  ['FDUSD', 'stablecoins'],
  ['BUSD', 'stablecoins'],
]

function entryFor(base: string, category: SymbolCategory): SymbolEntry {
  const symbol = `${base}USDT`
  const info = describeSymbol(symbol)
  return { symbol, base, name: info.baseName, quote: info.quote, category }
}

export const SYMBOL_CATALOGUE: readonly SymbolEntry[] = ASSETS.map(([base, category]) =>
  entryFor(base, category),
)

/**
 * Display metadata for any pair. Catalogue membership adds the category; a
 * manually entered pair still gets a name and quote from `describeSymbol`.
 */
export function symbolEntry(symbol: string): SymbolEntry {
  const normalised = symbol.trim().toUpperCase()
  const known = SYMBOL_CATALOGUE.find((entry) => entry.symbol === normalised)
  if (known) return known

  const info = describeSymbol(normalised)
  return {
    symbol: normalised,
    base: info.base,
    name: info.baseName,
    quote: info.quote,
    category: 'other',
  }
}

/** Catalogue matches for a query and category, keeping the curated order. */
export function searchSymbols(query: string, filter: SymbolFilter = 'all'): SymbolEntry[] {
  const needle = query.trim().toLowerCase()
  return SYMBOL_CATALOGUE.filter((entry) => {
    if (filter !== 'all' && entry.category !== filter) return false
    if (needle === '') return true
    return (
      entry.symbol.toLowerCase().includes(needle) ||
      entry.base.toLowerCase().includes(needle) ||
      entry.name.toLowerCase().includes(needle)
    )
  })
}

const RECENT_KEY = 'openview:recent-symbols'
export const MAX_RECENT_SYMBOLS = 6

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Move a symbol to the front of the recent list, de-duplicated and capped. */
export function pushRecentSymbol(
  symbols: readonly string[],
  symbol: string,
  max = MAX_RECENT_SYMBOLS,
): string[] {
  const normalised = symbol.trim().toUpperCase()
  if (!normalised) return [...symbols]
  return [normalised, ...symbols.filter((entry) => entry !== normalised)].slice(0, max)
}

export function loadRecentSymbols(storage: StorageLike): string[] {
  try {
    const raw = storage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
      .slice(0, MAX_RECENT_SYMBOLS)
  } catch {
    return []
  }
}

export function saveRecentSymbols(storage: StorageLike, symbols: readonly string[]): void {
  try {
    storage.setItem(RECENT_KEY, JSON.stringify(symbols.slice(0, MAX_RECENT_SYMBOLS)))
  } catch {
    // Quota or private mode: recents stay in memory for this session.
  }
}

export function browserSymbolStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
