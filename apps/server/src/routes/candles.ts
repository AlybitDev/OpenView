import type { CandlesResponse } from '@openview/shared'
import type { FastifyInstance } from 'fastify'
import { ApiError } from '../errors.ts'
import { parseCandlesQuery } from '../market/query.ts'
import type { CandleSource } from '../market/types.ts'

export function registerCandleRoutes(app: FastifyInstance, source: CandleSource): void {
  app.get('/api/candles', async (request): Promise<CandlesResponse> => {
    const parsed = parseCandlesQuery(request.query)
    if (!parsed.ok) {
      throw new ApiError('bad_request', parsed.message, 400)
    }

    const { symbol, interval, limit, endTime } = parsed.value
    const candles = await source.fetchCandles({ symbol, interval, limit, endTime })

    return { symbol, interval, candles }
  })
}
