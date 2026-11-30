import { describe, expect, it } from 'vitest'
import { createServer } from '../app.ts'

const exchange = {
  id: 'binance_us',
  label: 'Binance.US',
  symbolHint: 'Binance.US spot pairs',
}

describe('GET /api/exchange', () => {
  it('returns the active exchange metadata', async () => {
    const app = await createServer({ exchange })
    const response = await app.inject({ url: '/api/exchange' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual(exchange)
    await app.close()
  })

  it('is absent when no exchange is configured', async () => {
    const app = await createServer()
    const response = await app.inject({ url: '/api/exchange' })

    expect(response.statusCode).toBe(404)
    await app.close()
  })
})
