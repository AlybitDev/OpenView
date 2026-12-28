import type { AgentRequest, Candle, ChatMessage } from '@openview/shared'
import { afterEach, describe, expect, it } from 'vitest'
import Fastify, { type FastifyInstance } from 'fastify'
import type { Accounts } from '../agent/accounts.ts'
import { AgentBridge } from '../agent/bridge.ts'
import type { Runner } from '../agent/claudeCode.ts'
import type { Conversation, Provider } from '../agent/providers.ts'
import { findLevels } from '../agent/levels.ts'
import { createServer } from '../app.ts'
import { registerAgentRoutes } from './agent.ts'

/** A zig-zag between 90 and 110, so both extremes are swung to repeatedly. */
const candles: Candle[] = Array.from({ length: 120 }, (_, i) => {
  const price = 100 + 10 * Math.sin((i / 20) * Math.PI * 2)
  return { time: i * 60_000, open: price, high: price + 0.5, low: price - 0.5, close: price, volume: 1 }
})
const source = { fetchCandles: async () => candles }

let app: FastifyInstance | undefined
afterEach(async () => {
  await app?.close()
  app = undefined
})

const headers = { host: '127.0.0.1:8787', 'content-type': 'application/json' }
const rpc = (method: string, params?: unknown) => ({ jsonrpc: '2.0', id: 1, method, params })

/** A server with a fake chart that answers every command with what it received. */
async function withChart(answer: (request: AgentRequest) => unknown = ({ command }) => command) {
  const bridge = new AgentBridge(50)
  bridge.connect({
    id: 'tab',
    send: (request) => queueMicrotask(() => bridge.reply({ id: request.id, ok: true, result: answer(request) })),
  })
  app = Fastify()
  registerAgentRoutes(app, source, new Set(), bridge)
  return app
}

async function call(server: FastifyInstance, name: string, args: unknown) {
  const response = await server.inject({
    method: 'POST',
    url: '/mcp',
    headers,
    payload: rpc('tools/call', { name, arguments: args }),
  })
  const { result } = response.json()
  return { isError: result.isError === true, text: result.content[0].text as string }
}

describe('MCP endpoint', () => {
  it('completes the handshake and lists tools', async () => {
    const server = await createServer({ candleSource: source })
    app = server
    const init = await server.inject({
      method: 'POST',
      url: '/mcp',
      headers,
      payload: rpc('initialize', { protocolVersion: '2025-06-18' }),
    })
    expect(init.json().result.protocolVersion).toBe('2025-06-18')

    const notified = await server.inject({
      method: 'POST',
      url: '/mcp',
      headers,
      payload: { jsonrpc: '2.0', method: 'notifications/initialized' },
    })
    expect(notified.statusCode).toBe(202)

    const listed = await server.inject({ method: 'POST', url: '/mcp', headers, payload: rpc('tools/list') })
    expect(listed.json().result.tools.map((tool: { name: string }) => tool.name)).toContain('draw_levels')
  })

  it('turns away newer protocol versions so clients fall back', async () => {
    const server = await withChart()
    const response = await server.inject({
      method: 'POST',
      url: '/mcp',
      headers: { ...headers, 'mcp-protocol-version': '2026-07-28' },
      payload: rpc('server/discover'),
    })
    expect(response.statusCode).toBe(400)
  })

  it.each([
    ['a foreign origin', { ...headers, origin: 'https://evil.example' }, undefined, 403],
    ['a rebound host', { ...headers, host: 'evil.example' }, undefined, 403],
    ['a cross-site page', { ...headers, 'sec-fetch-site': 'cross-site' }, undefined, 403],
    ['another machine', headers, '192.168.1.20', 403],
    ['a preflight-free content type', { ...headers, 'content-type': 'text/plain' }, undefined, 415],
  ])('rejects %s', async (_name, requestHeaders, remoteAddress, status) => {
    const server = await createServer({ candleSource: source })
    app = server
    const response = await server.inject({
      method: 'POST',
      url: '/mcp',
      headers: requestHeaders,
      payload: JSON.stringify(rpc('tools/list')),
      ...(remoteAddress ? { remoteAddress } : {}),
    })
    expect(response.statusCode).toBe(status)
  })

  it.each([
    ['another machine by address', { host: '192.168.7.8:8787', origin: 'http://192.168.7.8:8787' }, 200],
    ['a domain pointed at us', { host: 'evil.example', origin: 'http://evil.example' }, 403],
    ['another site', { host: '192.168.7.8:8787', origin: 'http://evil.example' }, 403],
    ['another port on this machine', { host: '192.168.7.8:8787', origin: 'http://192.168.7.8:3000' }, 403],
  ])('opened to the network, answers %s with %i', async (_name, extra, status) => {
    app = Fastify()
    registerAgentRoutes(app, source, new Set(), undefined, undefined, true)
    const panel = await app.inject({ url: '/api/agent/status', headers: extra, remoteAddress: '192.168.7.20' })
    expect(panel.statusCode).toBe(status)
    // MCP stays on this machine either way.
    const mcp = await app.inject({
      method: 'POST',
      url: '/mcp',
      headers: { ...extra, 'content-type': 'application/json' },
      payload: rpc('tools/list'),
      remoteAddress: '192.168.7.20',
    })
    expect(mcp.statusCode).toBe(403)
  })

  it('guards the sign-in routes like the chat and reports refusals', async () => {
    const used: string[] = []
    const accounts = {
      use: async (provider: string) => {
        if (provider === 'chatgpt') throw new Error('Sign in with ChatGPT first.')
        used.push(provider)
      },
    } as unknown as Accounts
    app = Fastify()
    registerAgentRoutes(app, source, new Set(), undefined, undefined, false, accounts)
    const server = app
    const use = (payload: object, extra: Record<string, string> = headers) =>
      server.inject({ method: 'POST', url: '/api/agent/accounts/use', headers: extra, payload })
    expect((await use({ provider: 'claude-code' })).statusCode).toBe(204)
    expect((await use({ provider: 'claude-code' }, { ...headers, origin: 'https://evil.example' })).statusCode).toBe(403)
    expect((await use({ provider: 'other' })).statusCode).toBe(400)
    expect((await use({ provider: 'chatgpt' })).body).toContain('Sign in with ChatGPT first')
    expect(used).toEqual(['claude-code'])
    const foreign = { ...headers, origin: 'https://evil.example' }
    for (const url of ['/api/agent/chatgpt/start', '/api/agent/chatgpt/finish', '/api/agent/chatgpt/sign-out']) {
      expect((await server.inject({ method: 'POST', url, headers: foreign, payload: {} })).statusCode).toBe(403)
    }
    expect((await server.inject({ url: '/api/agent/accounts', headers: foreign })).statusCode).toBe(403)
  })

  it('lets a Claude Code run work on the tab that asked, only while it is answering', async () => {
    const bridge = new AgentBridge(50)
    const asked: string[] = []
    for (const id of ['focused', '']) {
      bridge.connect({
        id,
        send: (request) => {
          asked.push(id)
          queueMicrotask(() => bridge.reply({ id: request.id, ok: true, result: null }))
        },
      })
    }
    bridge.focus('focused')
    const tool = rpc('tools/call', { name: 'get_chart', arguments: {} })
    const callBack = (run: string) => server.inject({ method: 'POST', url: `/mcp?run=${run}`, headers, payload: tool })
    let during = 0
    let id = ''
    const runner: Runner = {
      name: 'claude-code',
      model: 'test',
      run: async ({ run }) => {
        id = run
        during = (await callBack(run)).statusCode
      },
    }
    const server = Fastify()
    app = server
    registerAgentRoutes(server, source, new Set(), bridge, { runner })
    const payload = { client: '', messages: [{ role: 'user', text: 'hi' }] }
    await server.inject({ method: 'POST', url: '/api/agent/chat', headers, payload })
    expect(during).toBe(200)
    // An empty tab id is still that tab, never the focused one.
    expect(asked).toEqual([''])
    expect((await callBack(id)).statusCode).toBe(403)
    expect(asked).toEqual([''])
  })

  it('keeps unpinned work on a local tab even when a remote one has focus', async () => {
    const bridge = new AgentBridge(50)
    const asked: string[] = []
    const tab = (id: string, remote: boolean) =>
      bridge.connect({
        id,
        remote,
        send: (request) => {
          asked.push(id)
          queueMicrotask(() => bridge.reply({ id: request.id, ok: true, result: null }))
        },
      })
    tab('remote', true)
    bridge.focus('remote')
    await bridge.call({ type: 'get_chart' })
    tab('local', false)
    await bridge.call({ type: 'get_chart' })
    expect(asked).toEqual(['remote', 'local'])
  })

  it('sends labelled, coloured levels to the chart', async () => {
    const server = await withChart()
    const { text } = await call(server, 'draw_levels', { symbol: 'btcusdt', levels: [{ price: 90, kind: 'support' }] })
    expect(JSON.parse(text)).toEqual({
      type: 'draw',
      symbol: 'BTCUSDT',
      drawings: [{ tool: 'horizontal', points: [{ price: 90 }], color: '#26a69a', text: 'Support' }],
    })
  })

  it('accepts ISO times and reports bad input to the model', async () => {
    const server = await withChart()
    const drawn = await call(server, 'draw', {
      drawings: [{ tool: 'trendline', points: [{ time: '1970-01-01T00:01:00Z', price: 1 }, { price: 2 }] }],
    })
    expect(JSON.parse(drawn.text).drawings[0].points).toEqual([{ time: 60_000, price: 1 }, { price: 2 }])
    expect(await call(server, 'draw_levels', { levels: [{ price: -1 }] })).toMatchObject({ isError: true })
  })

  it.each([null, [], 'all', { id: 'x' }])('refuses remove_drawings arguments %j', async (args) => {
    const server = await withChart()
    expect(await call(server, 'remove_drawings', args)).toMatchObject({ isError: true })
  })

  it('reads candles for the open chart when none is named', async () => {
    const server = await withChart(() => ({ symbol: 'ETHUSDT', interval: '1h' }))
    const { text } = await call(server, 'find_levels', {})
    expect(JSON.parse(text)).toMatchObject({ symbol: 'ETHUSDT', interval: '1h' })
  })

  it('says so when no chart is open', async () => {
    app = await createServer({ candleSource: source })
    expect((await call(app, 'get_chart', {})).text).toContain('No chart is open')
  })
})

describe('AgentBridge', () => {
  it('talks to the tab focused last and fails when it closes', async () => {
    const bridge = new AgentBridge()
    const seen: string[] = []
    const disconnect = bridge.connect({ id: 'a', send: () => seen.push('a') })
    bridge.connect({ id: 'b', send: () => seen.push('b') })
    bridge.focus('a')
    const pending = bridge.call({ type: 'get_chart' })
    disconnect()
    await expect(pending).rejects.toThrow('closed')
    expect(seen).toEqual(['a'])
  })
})

describe('background tabs', () => {
  it('do not take over by connecting or reconnecting', () => {
    const bridge = new AgentBridge(1)
    const seen: string[] = []
    const tab = (id: string) => ({ id, send: () => seen.push(id) })
    bridge.connect(tab('a'))
    bridge.focus('a')
    const background = bridge.connect(tab('b'))
    background()
    bridge.connect(tab('b'))
    void bridge.call({ type: 'get_chart' }).catch(() => {})
    expect(seen).toEqual(['a'])
  })
})

describe('findLevels', () => {
  it('finds the swing extremes on each side of the price', () => {
    const levels = findLevels(candles)
    expect(levels.map((level) => [level.kind, Math.round(level.price)])).toEqual([
      ['resistance', 111],
      ['support', 90],
    ])
    expect(levels.every((level) => level.touches > 2)).toBe(true)
  })

  it('returns nothing without data', () => {
    expect(findLevels([])).toEqual([])
  })
})

describe('chat routes', () => {
  const ask = (messages: unknown, client = 'tab') => ({ client, messages })
  const user = (text: string) => ({ role: 'user', text })

  async function chatServer(next: Conversation['next'], bridge = new AgentBridge(50)) {
    const histories: ChatMessage[][] = []
    const provider: Provider = {
      name: 'anthropic',
      model: 'test',
      start: (_system, history) => (histories.push(history), { next, addResults: () => {} }),
    }
    app = Fastify()
    registerAgentRoutes(app, source, new Set(), bridge, { provider })
    return { server: app, histories }
  }

  it('refuses to send a conversation to a model the panel did not show', async () => {
    const { server } = await chatServer(async () => ({ calls: [] }))
    const payload = { client: 'tab', provider: 'chatgpt', messages: [user('q')] }
    const response = await server.inject({ method: 'POST', url: '/api/agent/chat', headers, payload })
    expect(response.statusCode).toBe(409)
  })

  it('reports the model and rejects a malformed request', async () => {
    const { server } = await chatServer(async () => ({ calls: [] }))
    const status = await server.inject({ url: '/api/agent/status', headers })
    expect(status.json()).toEqual({ enabled: true, provider: 'anthropic', model: 'test' })
    const bad = await server.inject({ method: 'POST', url: '/api/agent/chat', headers, payload: ask([]) })
    expect(bad.statusCode).toBe(400)
  })

  it('streams the reply and trims a long history to start with the user', async () => {
    const { server, histories } = await chatServer(async (onText) => (onText('hi'), { calls: [] }))
    const long = Array.from({ length: 61 }, (_, i) => (i % 2 ? { role: 'assistant', text: 'a' } : user('q')))
    const response = await server.inject({ method: 'POST', url: '/api/agent/chat', headers, payload: ask(long) })
    expect(response.body).toBe('{"type":"text","delta":"hi"}\n{"type":"done"}\n')
    expect(histories[0]?.length).toBe(39)
    expect(histories[0]?.[0]?.role).toBe('user')
  })

  it('acts on the tab that asked, not the focused one', async () => {
    const bridge = new AgentBridge(50)
    const seen: string[] = []
    for (const id of ['', 'other']) {
      bridge.connect({
        id,
        send: (request) => {
          seen.push(id)
          queueMicrotask(() => bridge.reply({ id: request.id, ok: true, result: null }))
        },
      })
    }
    bridge.focus('other')
    let step = 0
    const { server } = await chatServer(
      async () => ({ calls: step++ ? [] : [{ id: '1', name: 'get_chart', args: {} }] }),
      bridge,
    )
    await server.inject({ method: 'POST', url: '/api/agent/chat', headers, payload: ask([user('look')], '') })
    expect(seen).toEqual([''])
  })

  it('aborts the model when the browser stops listening', async () => {
    let aborted: () => void = () => {}
    const stopped = new Promise<void>((resolve) => (aborted = resolve))
    const { server } = await chatServer(async (onText, signal) => {
      onText('working')
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()))
      aborted()
      signal.throwIfAborted()
      return { calls: [] }
    })
    const address = await server.listen({ port: 0, host: '127.0.0.1' })
    const abort = new AbortController()
    const response = await fetch(`${address}/api/agent/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(ask([user('go')])),
      signal: abort.signal,
    })
    await response.body?.getReader().read()
    abort.abort()
    await stopped
    server.server.closeAllConnections()
  })

  it('tells a tab from before an upgrade to reload', async () => {
    const bridge = new AgentBridge(50)
    bridge.connect({ id: 'old', outdated: true, send: () => {} })
    await expect(bridge.call({ type: 'workspace', action: 'set_chart', args: {} })).rejects.toThrow('Reload')
  })
})

describe('older candles', () => {
  it('passes end_time on to the exchange', async () => {
    const queries: { endTime?: number }[] = []
    app = Fastify()
    const recording = { fetchCandles: async (query: { endTime?: number }) => (queries.push(query), candles) }
    registerAgentRoutes(app, recording, new Set(), new AgentBridge(50))
    await call(app, 'get_candles', { symbol: 'BTCUSDT', interval: '1h', end_time: 1000 })
    expect(queries[0]?.endTime).toBe(1000)
  })
})
