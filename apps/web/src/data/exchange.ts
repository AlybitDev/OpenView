import type { ExchangeSummary } from '@openview/shared'

export const EXCHANGE_ENDPOINT = '/api/exchange'

/** Used until the server answers, or when the request fails. */
export const UNKNOWN_EXCHANGE: ExchangeSummary = {
  id: 'unknown',
  label: 'Exchange',
  symbolHint: 'Exchange spot pairs',
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/**
 * Reads the active exchange from the server. This is display metadata only, so
 * a failure must never block the chart: it falls back to a generic label.
 */
export async function fetchExchange(
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
): Promise<ExchangeSummary> {
  try {
    const response = await fetchImpl(EXCHANGE_ENDPOINT)
    if (!response.ok) return UNKNOWN_EXCHANGE

    const payload: unknown = await response.json()
    return isExchangeSummary(payload) ? payload : UNKNOWN_EXCHANGE
  } catch {
    return UNKNOWN_EXCHANGE
  }
}

function isExchangeSummary(value: unknown): value is ExchangeSummary {
  if (typeof value !== 'object' || value === null) return false
  const summary = value as Partial<ExchangeSummary>
  return (
    typeof summary.id === 'string' &&
    typeof summary.label === 'string' &&
    typeof summary.symbolHint === 'string'
  )
}
