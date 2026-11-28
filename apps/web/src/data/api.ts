import type { ApiErrorBody, Candle, CandlesResponse, ErrorCode, Interval } from '@openview/shared'

export class ApiClientError extends Error {
  readonly status: number
  readonly code: ErrorCode

  constructor(status: number, code: ErrorCode, message: string) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
  }
}

export interface FetchCandlesOptions {
  symbol: string
  interval: Interval
  limit?: number
  endTime?: number
  signal?: AbortSignal
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export const CANDLES_ENDPOINT = '/api/candles'

const ERROR_CODES: readonly ErrorCode[] = [
  'bad_request',
  'not_found',
  'upstream_error',
  'internal_error',
]

/**
 * Fetches candles from the OpenView server. Relative URL on purpose: the browser
 * only ever knows its own origin, never an exchange.
 */
export async function fetchCandles(
  options: FetchCandlesOptions,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
): Promise<CandlesResponse> {
  const { symbol, interval, limit = 500, endTime, signal } = options

  const params = new URLSearchParams({ symbol, interval, limit: String(limit) })
  if (endTime !== undefined) params.set('endTime', String(endTime))

  const response = await fetchImpl(`${CANDLES_ENDPOINT}?${params.toString()}`, { signal })

  if (!response.ok) {
    const body = await readErrorBody(response)
    throw new ApiClientError(response.status, body.error, body.message)
  }

  const payload: unknown = await response.json()
  if (!isCandlesResponse(payload)) {
    throw new ApiClientError(
      response.status,
      'internal_error',
      'The server returned an unexpected response',
    )
  }
  return payload
}

/** Human-readable message for anything that can reach a `catch`. */
export function describeError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message
  if (error instanceof TypeError) return 'Could not reach the OpenView server'
  if (error instanceof Error) return error.message
  return 'Something went wrong'
}

async function readErrorBody(response: Response): Promise<{ error: ErrorCode; message: string }> {
  const fallback = `Request failed with ${response.status}`
  try {
    const body = (await response.json()) as Partial<ApiErrorBody>
    const code = ERROR_CODES.find((candidate) => candidate === body.error) ?? 'internal_error'
    return { error: code, message: body.message ?? fallback }
  } catch {
    return { error: 'internal_error', message: fallback }
  }
}

function isCandlesResponse(value: unknown): value is CandlesResponse {
  if (typeof value !== 'object' || value === null) return false
  const body = value as Partial<CandlesResponse>
  return (
    typeof body.symbol === 'string' &&
    typeof body.interval === 'string' &&
    Array.isArray(body.candles) &&
    body.candles.every(isCandle)
  )
}

function isCandle(value: unknown): value is Candle {
  if (typeof value !== 'object' || value === null) return false
  const candle = value as Record<string, unknown>
  return (['time', 'open', 'high', 'low', 'close', 'volume'] as const).every(
    (key) => typeof candle[key] === 'number' && Number.isFinite(candle[key]),
  )
}
