import { existsSync } from 'node:fs'
import { join } from 'node:path'
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify'
import fastifyStatic from '@fastify/static'

export interface ServerOptions {
  /** Directory containing the built web app (index.html + assets). */
  webDist?: string
  /** Serve the built web app and fall back to index.html for client routes. */
  serveStatic?: boolean
  logger?: FastifyServerOptions['logger']
}

export async function createServer(options: ServerOptions = {}): Promise<FastifyInstance> {
  const { webDist, serveStatic = false, logger = false } = options
  const app = Fastify({ logger })
  const indexFile = webDist ? join(webDist, 'index.html') : null
  const hasBuild = indexFile !== null && existsSync(indexFile)

  app.get('/api/health', async () => ({ status: 'ok', uptime: Math.round(process.uptime()) }))

  if (serveStatic && webDist && hasBuild) {
    await app.register(fastifyStatic, { root: webDist })
  }

  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith('/api/')) {
      reply.code(404)
      return { error: 'not_found', path: request.url }
    }
    if (!webDist || !hasBuild) {
      reply.code(503).type('text/plain; charset=utf-8')
      return 'Web build not found. Run `npm run build` first.\n'
    }
    return reply.sendFile('index.html')
  })

  return app
}
