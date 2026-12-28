import { createAccounts } from './agent/accounts.ts'
import { chatGptAuth } from './agent/chatgptAuth.ts'
import { providerFromEnv } from './agent/providers.ts'
import { fileStore } from './agent/store.ts'
import { createServer } from './app.ts'
import { loadConfig, loopbackMcpUrl } from './config.ts'
import { createCandleService } from './market/candles.ts'
import {
  createExchangeAdapter,
  exchangeDefinition,
  exchangeStreamUrl,
  exchangeSummary,
  parseExchangeId,
} from './market/exchanges.ts'
import { createCandleStreamHub } from './market/stream.ts'
import { createWebSocketFactory } from './sockets.ts'

const config = loadConfig()

const exchange = exchangeDefinition(config.exchange)
const adapter = createExchangeAdapter(exchange, { baseUrl: process.env[exchange.restUrlEnv] })
const candleSource = createCandleService(adapter)
const liveStream = createCandleStreamHub({
  createSocket: createWebSocketFactory(),
  streamUrl: (key) => exchangeStreamUrl(exchange, key, process.env[exchange.streamUrlEnv]),
})

// Claude Code runs on this machine and calls back over loopback.
const mcpUrl = loopbackMcpUrl(config)
const agent = providerFromEnv(process.env, fetch, mcpUrl)
const store = fileStore()
const accounts = createAccounts({ auth: chatGptAuth({ store }), store, fallback: agent, mcpUrl })

const app = await createServer({
  ...config,
  agent,
  accounts,
  exchange: exchangeSummary(exchange),
  candleSource,
  liveStream,
  logger: true,
})

app.log.info({ exchange: exchange.id }, 'market data exchange')

// A typo in EXCHANGE must not swap venues silently.
const requestedExchange = process.env.EXCHANGE?.trim()
if (requestedExchange && parseExchangeId(requestedExchange) === null) {
  app.log.warn({ requested: requestedExchange, using: exchange.id }, 'unknown EXCHANGE')
}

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
