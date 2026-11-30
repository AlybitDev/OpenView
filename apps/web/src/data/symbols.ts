/**
 * Presentation metadata for exchange symbols. Exchange APIs only give us
 * `BTCUSDT`, but a chart header should read "Bitcoin / TetherUS · CRYPTO".
 */
export interface SymbolInfo {
  symbol: string
  base: string
  quote: string
  /** Human name of the base asset, e.g. "Bitcoin". */
  baseName: string
  /** Human pair name, e.g. "Bitcoin / TetherUS". */
  title: string
  market: 'CRYPTO'
}

const BASE_NAMES: Record<string, string> = {
  AAVE: 'Aave',
  ADA: 'Cardano',
  ALGO: 'Algorand',
  APT: 'Aptos',
  ARB: 'Arbitrum',
  ATOM: 'Cosmos',
  AVAX: 'Avalanche',
  BCH: 'Bitcoin Cash',
  BNB: 'BNB',
  BONK: 'Bonk',
  BTC: 'Bitcoin',
  BUSD: 'Binance USD',
  CRV: 'Curve',
  DAI: 'Dai',
  DOGE: 'Dogecoin',
  DOT: 'Polkadot',
  ETC: 'Ethereum Classic',
  ETH: 'Ethereum',
  FDUSD: 'First Digital USD',
  FIL: 'Filecoin',
  ICP: 'Internet Computer',
  INJ: 'Injective',
  JUP: 'Jupiter',
  LDO: 'Lido DAO',
  LINK: 'Chainlink',
  LTC: 'Litecoin',
  MATIC: 'Polygon',
  MKR: 'Maker',
  NEAR: 'NEAR',
  OP: 'Optimism',
  PEPE: 'Pepe',
  POL: 'Polygon',
  RNDR: 'Render',
  SEI: 'Sei',
  SHIB: 'Shiba Inu',
  SOL: 'Solana',
  SUI: 'Sui',
  TIA: 'Celestia',
  TON: 'Toncoin',
  TRX: 'TRON',
  TUSD: 'TrueUSD',
  UNI: 'Uniswap',
  USDC: 'USD Coin',
  VET: 'VeChain',
  WIF: 'dogwifhat',
  XLM: 'Stellar',
  XRP: 'XRP',
}

const QUOTE_NAMES: Record<string, string> = {
  AUD: 'Australian Dollar',
  BNB: 'BNB',
  BRL: 'Brazilian Real',
  BTC: 'Bitcoin',
  BUSD: 'Binance USD',
  DAI: 'Dai',
  ETH: 'Ethereum',
  EUR: 'Euro',
  FDUSD: 'First Digital USD',
  GBP: 'British Pound',
  JPY: 'Japanese Yen',
  TRY: 'Turkish Lira',
  TUSD: 'TrueUSD',
  USD: 'US Dollar',
  USDC: 'USD Coin',
  USDT: 'TetherUS',
}

/** Longest first, so `BTCUSDT` does not match the BTC quote before USDT. */
const QUOTES = Object.keys(QUOTE_NAMES).sort((a, b) => b.length - a.length)

/** Splits an exchange symbol into base and quote using the known quote list. */
export function describeSymbol(symbol: string): SymbolInfo {
  const normalised = symbol.trim().toUpperCase()
  const quote = QUOTES.find((candidate) => normalised.endsWith(candidate))
  const base = quote ? normalised.slice(0, -quote.length) : normalised

  const baseName = BASE_NAMES[base] ?? base
  const quoteName = quote ? (QUOTE_NAMES[quote] ?? quote) : ''

  return {
    symbol: normalised,
    base,
    quote: quote ?? '',
    baseName,
    title: quoteName ? `${baseName} / ${quoteName}` : baseName,
    market: 'CRYPTO',
  }
}

/** Stable accent colour per symbol, derived from its name rather than a logo. */
export function symbolAccent(symbol: string): string {
  let hash = 0
  for (const character of symbol) {
    hash = (hash * 31 + character.charCodeAt(0)) % 360
  }
  return `hsl(${hash} 62% 52%)`
}
