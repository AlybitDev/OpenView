import { describe, expect, it } from 'vitest'
import { ApiClientError, CANDLES_ENDPOINT, describeError, fetchCandles } from './api.ts'

const candle = { time: 1, open: 2, high: 3, low: 1, close: 2.5, volume: 10 }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('fetchCandles', () => {
  it('requests the server endpoint with query parameters', async () => {
    const calls: string[] = []
    const response = await fetchCandles({ symbol: 'BTCUSDT', interval: '15m', limit: 250 }, (input) => {
      calls.push(input)
      return Promise.resolve(
        jsonResponse({ symbol: 'BTCUSDT', interval: '15m', candles: [candle] }),
      )
    })

    expect(calls[0]).toBe(`${CANDLES_ENDPOINT}?symbol=BTCUSDT&interval=15m&limit=250`)
    expect(response.candles).toEqual([candle])
  })

  it('includes endTime when paging backwards', async () => {
    let called = ''
    await fetchCandles({ symbol: 'ETHUSDT', interval: '1h', endTime: 1795893300000 }, (input) => {
      called = input
      return Promise.resolve(jsonResponse({ symbol: 'ETHUSDT', interval: '1h', candles: [] }))
    })

    expect(called).toContain('endTime=1795893300000')
  })

  it('surfaces the server error code and message', async () => {
    const error = await fetchCandles({ symbol: 'BTCUSDT', interval: '15m' }, () =>
      Promise.resolve(
        jsonResponse({ error: 'bad_request', message: 'interval must be one of 1m' }, 400),
      ),
    ).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ApiClientError)
    expect(error).toMatchObject({
      status: 400,
      code: 'bad_request',
      message: 'interval must be one of 1m',
    })
  })

  it('falls back to the status when the error body is not JSON', async () => {
    const error = await fetchCandles({ symbol: 'BTCUSDT', interval: '15m' }, () =>
      Promise.resolve(new Response('<html>blocked</html>', { status: 502 })),
    ).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ApiClientError)
    expect(error).toMatchObject({ status: 502, message: 'Request failed with 502' })
  })

  it('rejects a success payload that is not a candle series', async () => {
    const error = await fetchCandles({ symbol: 'BTCUSDT', interval: '15m' }, () =>
      Promise.resolve(jsonResponse({ symbol: 'BTCUSDT', interval: '15m', candles: [{ time: 1 }] })),
    ).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(ApiClientError)
    expect((error as ApiClientError).message).toContain('unexpected response')
  })
})

describe('describeError', () => {
  it('uses the API message for API errors', () => {
    expect(describeError(new ApiClientError(400, 'bad_request', 'nope'))).toBe('nope')
  })

  it('explains network failures', () => {
    expect(describeError(new TypeError('fetch failed'))).toBe('Could not reach the OpenView server')
  })

  it('falls back for non-errors', () => {
    expect(describeError('boom')).toBe('Something went wrong')
  })
})
