import type { AgentReply, ChatEvent, ChatMessage } from '@openview/shared'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { hostname as machineName } from 'node:os'
import { AgentBridge } from '../agent/bridge.ts'
import type { Accounts } from '../agent/accounts.ts'
import { runChat, SYSTEM_PROMPT } from '../agent/chat.ts'
import { handleMcp, PROTOCOL_VERSIONS } from '../agent/mcp.ts'
import { agentStatus, type ProviderSetup } from '../agent/providers.ts'
import type { ToolContext } from '../agent/tools.ts'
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
  assertJson(request)
}

/**
 * The same protection once the user has opened the assistant to their network.
 * Only an address or this machine's own name is accepted as `Host`: a hostile
 * site cannot point either at us, unlike a domain it owns.
 */
function assertNetwork(request: FastifyRequest): void {
  const { origin, host, accept } = request.headers
  const site = request.headers['sec-fetch-site']
  const name = hostname(`http://${host ?? ''}`).toLowerCase()
  const own = machineName().toLowerCase()
  const known = LOOPBACK_NAMES.has(name) || isIP(name.replace(/^\[|\]$/g, '')) !== 0 || name === own || name === `${own}.local`
  const sameOrigin = origin === undefined || origin === `http://${host}` || origin === `https://${host}`
  // Browsers omit sec-fetch-site over plain http, so an <img> could open the stream.
  const stream = !request.url.startsWith('/api/agent/stream') || accept?.includes('text/event-stream')
  if (!known || !sameOrigin || !stream || !(site === undefined || site === 'same-origin' || site === 'none')) {
    throw new ApiError('bad_request', 'This address may not use the assistant.', 403)
  }
  assertJson(request)
}

function assertJson(request: FastifyRequest): void {
  // Anything but JSON could be sent cross-site without a preflight.
  if (request.method === 'POST' && !request.headers['content-type']?.startsWith('application/json')) {
    throw new ApiError('bad_request', 'Content-Type must be application/json.', 415)
  }
}

function isReply(body: unknown): body is AgentReply {
  const reply = body as Partial<AgentReply> | null
  return typeof reply?.id === 'string' && typeof reply.ok === 'boolean'
}

const MAX_HISTORY = 40

function chatRequest(body: unknown): { client: string; messages: ChatMessage[] } | null {
  const { client, messages } = (body ?? {}) as { client?: unknown; messages?: unknown }
  if (typeof client !== 'string' || !Array.isArray(messages)) return null
  const valid = messages.every((m: Partial<ChatMessage> | null) => {
    return (m?.role === 'user' || m?.role === 'assistant') && typeof m.text === 'string' && m.text !== ''
  })
  const recent = (messages as ChatMessage[]).slice(-MAX_HISTORY)
  // Model APIs want the conversation to start and end with the user.
  while (recent[0]?.role === 'assistant') recent.shift()
  return valid && recent.at(-1)?.role === 'user' ? { client, messages: recent } : null
}

/** Signing in and choosing a model, behind the same check as the chat itself. */
function registerAccountRoutes(app: FastifyInstance, accounts: Accounts, assert: (request: FastifyRequest) => void): void {
  /** Turns a refusal into a message the panel can show. */
  const attempt = async <T>(work: () => Promise<T>): Promise<T> => {
    try {
      return await work()
    } catch (error) {
      throw new ApiError('bad_request', error instanceof Error ? error.message : 'That did not work.', 400)
    }
  }

  app.get('/api/agent/accounts', async (request) => {
    assert(request)
    return attempt(() => accounts.overview())
  })

  app.post<{ Body: { provider?: unknown; model?: unknown } | null }>('/api/agent/accounts/use', async (request, reply) => {
    assert(request)
    const { provider, model } = request.body ?? {}
    if (provider !== 'chatgpt' && provider !== 'claude-code') throw new ApiError('bad_request', 'Unknown provider.', 400)
    const local = LOOPBACK_ADDRESSES.has(request.ip)
    await attempt(() => accounts.use(provider, typeof model === 'string' ? model : undefined, local))
    return reply.code(204).send()
  })

  app.post<{ Body: { newAccount?: unknown } | null }>('/api/agent/chatgpt/start', async (request) => {
    assert(request)
    const newAccount = request.body?.newAccount === true
    return { url: await attempt(() => accounts.startChatGpt(newAccount)) }
  })

  app.post<{ Body: { url?: unknown } | null }>('/api/agent/chatgpt/finish', async (request, reply) => {
    assert(request)
    const url = request.body?.url
    if (typeof url !== 'string') throw new ApiError('bad_request', 'Paste the address the sign-in ended on.', 400)
    await attempt(() => accounts.finishChatGpt(url))
    return reply.code(204).send()
  })

  app.post('/api/agent/chatgpt/sign-out', async (request, reply) => {
    assert(request)
    await attempt(() => accounts.signOutChatGpt())
    return reply.code(204).send()
  })
}

/** The MCP endpoint, the chat panel and the link to the open chart. */
export function registerAgentRoutes(
  app: FastifyInstance,
  candles: CandleSource,
  activeStreams: Set<() => void>,
  bridge = new AgentBridge(),
  setup: ProviderSetup = { reason: 'No model is configured.' },
  network = false,
  accounts?: Accounts,
): void {
  /** What answers right now; it changes when the user picks in the panel. */
  const current = async () => (accounts ? accounts.setup() : setup)

  // The panel's routes; /mcp stays local whatever this says.
  const assertPanel = network ? assertNetwork : assertLocal

  app.get('/api/agent/status', async (request) => {
    assertPanel(request)
    return agentStatus(await current())
  })

  if (accounts) registerAccountRoutes(app, accounts, assertPanel)

  /** Chats that Claude Code is answering now; only these may call back. */
  const runs = new Map<string, { client: string; signal: AbortSignal }>()

  // Spends the user's API credit, hence the same local-only check.
  app.post('/api/agent/chat', async (request, reply) => {
    assertPanel(request)
    // Listening before anything is awaited, so an early Stop is not lost.
    const stopped = new AbortController()
    const stop = () => stopped.abort()
    reply.raw.on('close', stop)
    const active = await current()
    if ('reason' in active) throw new ApiError('bad_request', active.reason, 400)
    const chat = chatRequest(request.body)
    if (!chat) throw new ApiError('bad_request', 'Not a chat request.', 400)
    // The panel names what it showed: a conversation must not go elsewhere unseen.
    const shown = (request.body as { provider?: unknown }).provider
    const name = 'runner' in active ? active.runner.name : active.provider.name
    if (shown !== undefined && shown !== name) {
      throw new ApiError('bad_request', 'The assistant’s model was changed. Check it and send again.', 409)
    }

    reply.hijack()
    reply.raw.writeHead(200, { 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache' })
    if (reply.raw.destroyed) stop()
    activeStreams.add(stop)
    const emit = (event: ChatEvent) => {
      if (!reply.raw.destroyed) reply.raw.write(`${JSON.stringify(event)}\n`)
    }
    try {
      stopped.signal.throwIfAborted()
      if ('runner' in active) {
        const run = randomUUID()
        runs.set(run, { client: chat.client, signal: stopped.signal })
        try {
          await active.runner.run({
            system: SYSTEM_PROMPT,
            history: chat.messages,
            run,
            emit,
            signal: stopped.signal,
          })
        } finally {
          runs.delete(run)
        }
      } else {
        await runChat({
          provider: active.provider,
          history: chat.messages,
          // Act on the tab that asked, whichever one has focus by now.
          context: { bridge: { call: (command) => bridge.call(command, chat.client) }, candles, signal: stopped.signal },
          emit,
          signal: stopped.signal,
        })
      }
    } catch (error) {
      if (!stopped.signal.aborted) {
        request.log.error(error)
        emit({ type: 'error', message: error instanceof Error ? error.message : 'The assistant failed' })
      }
    }
    emit({ type: 'done' })
    activeStreams.delete(stop)
    reply.raw.end()
  })

  app.get<{ Querystring: { client?: string; v?: string } }>('/api/agent/stream', (request, reply) => {
    assertPanel(request)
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
      outdated: request.query.v !== '10',
      remote: !LOOPBACK_ADDRESSES.has(request.ip),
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
    assertPanel(request)
    if (!isReply(request.body)) throw new ApiError('bad_request', 'Not a chart reply.', 400)
    bridge.reply(request.body)
    return reply.code(204).send()
  })

  app.post<{ Body: { client?: unknown } | null }>('/api/agent/focus', async (request, reply) => {
    assertPanel(request)
    if (typeof request.body?.client === 'string') bridge.focus(request.body.client)
    return reply.code(204).send()
  })

  app.post<{ Querystring: { run?: string } }>('/mcp', async (request, reply) => {
    assertLocal(request)
    const version = request.headers['mcp-protocol-version']
    if (typeof version === 'string' && !PROTOCOL_VERSIONS.includes(version)) {
      return reply.code(400).send({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: `Unsupported protocol version. Supported: ${PROTOCOL_VERSIONS.join(', ')}` },
      })
    }
    // Set by the chat panel's own Claude Code: it works on the tab that asked,
    // and no longer at all once that chat is stopped, even for calls in transit.
    const { run } = request.query
    let context: ToolContext = { bridge, candles }
    if (run !== undefined) {
      const chat = runs.get(run)
      if (!chat || chat.signal.aborted) throw new ApiError('bad_request', 'That chat has ended.', 403)
      const call: ToolContext['bridge']['call'] = (command) =>
        chat.signal.aborted ? Promise.reject(new Error('The user stopped the chat.')) : bridge.call(command, chat.client)
      context = { bridge: { call }, candles, signal: chat.signal }
    }
    const response = await handleMcp(request.body, context)
    return response === null ? reply.code(202).send() : response
  })

  // No server-initiated stream and no sessions to delete.
  app.route({
    method: ['GET', 'DELETE'],
    url: '/mcp',
    handler: async (_request, reply) => reply.code(405).header('allow', 'POST').send(),
  })
}
