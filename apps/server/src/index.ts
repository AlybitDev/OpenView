import { createServer } from './app.ts'
import { loadConfig } from './config.ts'
import { createBinanceAdapter } from './market/adapters/binance.ts'
import { createCandleService } from './market/candles.ts'

const config = loadConfig()

const adapter = createBinanceAdapter({ baseUrl: process.env.BINANCE_API_URL })
const candleSource = createCandleService(adapter)

const app = await createServer({ ...config, candleSource, logger: true })

try {
  await app.listen({ port: config.port, host: config.host })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
