import { describe, expect, it } from 'vitest'
import { EXCHANGE_ENDPOINT, fetchExchange, UNKNOWN_EXCHANGE } from './exchange.ts'

const summary = {
  id: 'binance_us',
  label: 'Binance.US',
  symbolHint: 'Binance.US spot pairs',
}

function fakeFetch(response: () => Response | Promise<Response>): typeof fetch {
  return (async (input: Parameters<typeof fetch>[0]) => {
    expect(String(input)).toBe(EXCHANGE_ENDPOINT)
    return response()
  }) as typeof fetch
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('fetchExchange', () => {
  it('returns the exchange summary', async () => {
    await expect(fetchExchange(fakeFetch(() => json(summary)))).resolves.toEqual(summary)
  })

  it('falls back when the route is missing or the body is wrong', async () => {
    await expect(
      fetchExchange(fakeFetch(() => json({ error: 'not_found' }, 404))),
    ).resolves.toEqual(UNKNOWN_EXCHANGE)
    await expect(
      fetchExchange(fakeFetch(() => json({ id: 'binance', label: 3 }))),
    ).resolves.toEqual(UNKNOWN_EXCHANGE)
    await expect(
      fetchExchange(fakeFetch(() => new Response('<html>'))),
    ).resolves.toEqual(UNKNOWN_EXCHANGE)
  })

  it('falls back when the server cannot be reached', async () => {
    await expect(
      fetchExchange(fakeFetch(() => Promise.reject(new TypeError('offline')))),
    ).resolves.toEqual(UNKNOWN_EXCHANGE)
  })
})
