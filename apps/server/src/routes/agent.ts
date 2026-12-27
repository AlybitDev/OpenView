import type { AgentReply } from '@openview/shared'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { AgentBridge } from '../agent/bridge.ts'
import { handleMcp, PROTOCOL_VERSIONS } from '../agent/mcp.ts'
import { ApiError } from '../errors.ts'
import type { CandleSource } from '../market/types.ts'

const HEARTBEAT_MS = 15_000
const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '[::1]'])
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

function hostname(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

/**
 * These routes move the user's chart without a login, so only this machine may
 * use them. The `Host` and `Origin` checks stop web pages reaching them through
 * the user's own browser (cross-site requests and DNS rebinding).
 */
function assertLocal(request: FastifyRequest): void {
  const { origin, host } = request.headers
  // A cross-site GET carries no Origin, but browsers do say where it came from.
  const site = request.headers['sec-fetch-site']
  const local =
    (site === undefined || site === 'same-origin' || site === 'none') &&
    LOOPBACK_ADDRESSES.has(request.ip) &&
    LOOPBACK_NAMES.has(hostname(`http://${host ?? ''}`)) &&
    (origin === undefined || LOOPBACK_NAMES.has(hostname(origin)))
  if (!local) throw new ApiError('bad_request', 'The assistant connection is local only.', 403)
  // Anything but JSON could be sent cross-site without a preflight.
  if (request.method === 'POST' && !request.headers['content-type']?.startsWith('application/json')) {
    throw new ApiError('bad_request', 'Content-Type must be application/json.', 415)
  }
}

function isReply(body: unknown): body is AgentReply {
  const reply = body as Partial<AgentReply> | null
  return typeof reply?.id === 'string' && typeof reply.ok === 'boolean'
}

/** The MCP endpoint and the link to the open chart. */
export function registerAgentRoutes(
  app: FastifyInstance,
  candles: CandleSource,
  activeStreams: Set<() => void>,
  bridge = new AgentBridge(),
): void {
  app.get<{ Querystring: { client?: string } }>('/api/agent/stream', (request, reply) => {
    assertLocal(request)
    reply.hijack()
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    })
    reply.raw.write(': connected\n\n')

    const disconnect = bridge.connect({
      id: request.query.client ?? '',
      send: (command) => void reply.raw.write(`data: ${JSON.stringify(command)}\n\n`),
    })
    const heartbeat = setInterval(() => reply.raw.write(': ping\n\n'), HEARTBEAT_MS)
    const close = () => {
      if (!activeStreams.delete(close)) return
      clearInterval(heartbeat)
      disconnect()
      if (!reply.raw.writableEnded) reply.raw.end()
    }
    activeStreams.add(close)
    request.raw.on('close', close)
  })

  app.post('/api/agent/reply', async (request, reply) => {
    assertLocal(request)
    if (!isReply(request.body)) throw new ApiError('bad_request', 'Not a chart reply.', 400)
    bridge.reply(request.body)
    return reply.code(204).send()
  })

  app.post<{ Body: { client?: unknown } | null }>('/api/agent/focus', async (request, reply) => {
    assertLocal(request)
    if (typeof request.body?.client === 'string') bridge.focus(request.body.client)
    return reply.code(204).send()
  })

  app.post('/mcp', async (request, reply) => {
    assertLocal(request)
    const version = request.headers['mcp-protocol-version']
    if (typeof version === 'string' && !PROTOCOL_VERSIONS.includes(version)) {
      return reply.code(400).send({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: `Unsupported protocol version. Supported: ${PROTOCOL_VERSIONS.join(', ')}` },
      })
    }
    const response = await handleMcp(request.body, { bridge, candles })
    return response === null ? reply.code(202).send() : response
  })

  // No server-initiated stream and no sessions to delete.
  app.route({
    method: ['GET', 'DELETE'],
    url: '/mcp',
    handler: async (_request, reply) => reply.code(405).header('allow', 'POST').send(),
  })
}
