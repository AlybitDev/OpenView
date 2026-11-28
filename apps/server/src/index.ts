import { createServer } from './app.ts'
import { loadConfig } from './config.ts'
import { createBinanceAdapter } from './market/adapters/binance.ts'
import { createCandleService } from './market/candles.ts'
import { binanceStreamUrl, createCandleStreamHub } from './market/stream.ts'
import { createWebSocketFactory } from './sockets.ts'

const config = loadConfig()

const adapter = createBinanceAdapter({ baseUrl: process.env.BINANCE_API_URL })
const candleSource = createCandleService(adapter)
const liveStream = createCandleStreamHub({
  createSocket: createWebSocketFactory(),
  streamUrl: (key) => binanceStreamUrl(key, process.env.BINANCE_STREAM_URL),
})

const app = await createServer({ ...config, candleSource, liveStream, logger: true })

async function shutdown(): Promise<void> {
  liveStream.shutdown()
  await app.close()
  process.exit(0)
}

process.once('SIGINT', () => void shutdown())
process.once('SIGTERM', () => void shutdown())

try {
  await app.listen({ port: config.port, host: config.host })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
