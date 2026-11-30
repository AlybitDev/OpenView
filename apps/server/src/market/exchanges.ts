import type { ExchangeSummary } from '@openview/shared'
import { createBinanceAdapter } from './adapters/binance.ts'
import { binanceStreamUrl, type StreamKey } from './stream.ts'
import type { MarketDataAdapter } from './types.ts'

export type ExchangeId = 'binance' | 'binance_us'

export interface ExchangeDefinition {
  id: ExchangeId
  label: string
  /** Public REST base URL. */
  restUrl: string
  /** Public WebSocket base URL. */
  streamUrl: string
  /** Environment overrides, documented in the README. */
  restUrlEnv: string
  streamUrlEnv: string
  /** Copy for the symbol picker. */
  symbolHint: string
}

const BINANCE: ExchangeDefinition = {
  id: 'binance',
  label: 'Binance',
  restUrl: 'https://api.binance.com',
  streamUrl: 'wss://stream.binance.com:9443',
  restUrlEnv: 'BINANCE_API_URL',
  streamUrlEnv: 'BINANCE_STREAM_URL',
  symbolHint: 'Binance spot pairs',
}

const BINANCE_US: ExchangeDefinition = {
  id: 'binance_us',
  label: 'Binance.US',
  restUrl: 'https://api.binance.us',
  streamUrl: 'wss://stream.binance.us:9443',
  restUrlEnv: 'BINANCE_US_API_URL',
  streamUrlEnv: 'BINANCE_US_STREAM_URL',
  symbolHint: 'Binance.US spot pairs',
}

export const EXCHANGES: Readonly<Record<ExchangeId, ExchangeDefinition>> = {
  binance: BINANCE,
  binance_us: BINANCE_US,
}

export const DEFAULT_EXCHANGE_ID: ExchangeId = 'binance'

const ALIASES = new Map<string, ExchangeId>([
  ['binance', 'binance'],
  ['binance_us', 'binance_us'],
  ['binance-us', 'binance_us'],
  ['binance.us', 'binance_us'],
  ['binanceus', 'binance_us'],
  ['us', 'binance_us'],
])

/** Resolve an `EXCHANGE` value, or null when it is absent or unrecognised. */
export function parseExchangeId(raw: string | undefined): ExchangeId | null {
  if (raw === undefined) return null
  return ALIASES.get(raw.trim().toLowerCase()) ?? null
}

/** Resolve `EXCHANGE`, falling back to the default for a missing or unknown value. */
export function resolveExchangeId(raw: string | undefined): ExchangeId {
  return parseExchangeId(raw) ?? DEFAULT_EXCHANGE_ID
}

export function exchangeDefinition(id: ExchangeId): ExchangeDefinition {
  return EXCHANGES[id]
}

/** Wire a Binance-protocol adapter to one exchange's endpoints and identity. */
export function createExchangeAdapter(
  exchange: ExchangeDefinition,
  options: { baseUrl?: string; fetchImpl?: typeof fetch } = {},
): MarketDataAdapter {
  return createBinanceAdapter({
    name: exchange.id,
    baseUrl: options.baseUrl?.trim() || exchange.restUrl,
    fetchImpl: options.fetchImpl,
  })
}

/** Build the kline stream URL, letting an environment override win. */
export function exchangeStreamUrl(
  exchange: ExchangeDefinition,
  key: StreamKey,
  override?: string,
): string {
  return binanceStreamUrl(key, override?.trim() || exchange.streamUrl)
}

/** Metadata safe to send to the browser. */
export function exchangeSummary(exchange: ExchangeDefinition): ExchangeSummary {
  return { id: exchange.id, label: exchange.label, symbolHint: exchange.symbolHint }
}
