import type { ChatEvent } from '@openview/shared'
import { describe, expect, it } from 'vitest'
import { runChat } from './chat.ts'
import { providerFromEnv, type Provider } from './providers.ts'
import { callTool, TOOLS } from './tools.ts'

/** A fake model API that replays one event stream per request. */
function api(...replies: object[][]) {
  const sent: Record<string, unknown>[] = []
  const send = (async (_url: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>)
    const events = replies.shift() ?? []
    return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''))
  }) as typeof fetch
  return { send, sent }
}

function provider(env: NodeJS.ProcessEnv, send: typeof fetch): Provider {
  const setup = providerFromEnv(env, send)
  if (!('provider' in setup)) throw new Error('reason' in setup ? setup.reason : 'Not an API provider')
  return setup.provider
}

async function run(model: Provider) {
  const events: ChatEvent[] = []
  const commands: unknown[] = []
  await runChat({
    provider: model,
    history: [{ role: 'user', text: 'open four charts' }],
    context: {
      bridge: { call: async (command) => (commands.push(command), { ok: true }) },
      candles: { fetchCandles: async () => [] },
    },
    emit: (event) => events.push(event),
    signal: new AbortController().signal,
  })
  return { events, commands }
}

const call = { type: 'workspace', action: 'set_layout', args: { count: 4 } }
const statuses = (events: ChatEvent[]) => events.flatMap((e) => (e.type === 'tool' ? [e.status] : []))

describe('runChat with Anthropic', () => {
  it('runs tool calls and replays thinking blocks unchanged', async () => {
    const block = (index: number, content_block: object, ...deltas: object[]) => [
      { type: 'content_block_start', index, content_block },
      ...deltas.map((delta) => ({ type: 'content_block_delta', index, delta })),
    ]
    const model = api(
      [
        ...block(0, { type: 'thinking', thinking: '', signature: '' }, { type: 'signature_delta', signature: 'sig' }),
        ...block(
          1,
          { type: 'tool_use', id: 't1', name: 'set_layout', input: {} },
          { type: 'input_json_delta', partial_json: '{"cou' },
          { type: 'input_json_delta', partial_json: 'nt":4}' },
        ),
        { type: 'message_delta', delta: { stop_reason: 'tool_use' } },
      ],
      [
        ...block(0, { type: 'text', text: '' }, { type: 'text_delta', text: 'Done.' }),
        { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
      ],
    )
    const { events, commands } = await run(provider({ ANTHROPIC_API_KEY: 'k' }, model.send))

    expect(commands).toEqual([call])
    expect(statuses(events)).toEqual(['running', 'done'])
    expect(events.at(-1)).toEqual({ type: 'text', delta: 'Done.' })
    expect(model.sent[1]?.messages).toMatchObject([
      { role: 'user' },
      { role: 'assistant', content: [{ type: 'thinking', signature: 'sig' }, { input: { count: 4 } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1' }] },
    ])
  })

  it('runs nothing from a reply that was cut off', async () => {
    const model = api([
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't', name: 'set_layout' } },
      { type: 'message_delta', delta: { stop_reason: 'max_tokens' } },
    ])
    const { events, commands } = await run(provider({ ANTHROPIC_API_KEY: 'k' }, model.send))
    expect(commands).toEqual([])
    expect(events).toMatchObject([{ type: 'error' }])
  })
})

describe('runChat with an OpenAI-compatible API', () => {
  it('assembles streamed tool calls and reports bad arguments back', async () => {
    const delta = (value: object, finish_reason: string | null = null) => ({
      choices: [{ delta: value, finish_reason }],
    })
    const part = (index: number, args: string, name?: string) => ({
      index,
      ...(name ? { id: `c${index}`, function: { name, arguments: args } } : { function: { arguments: args } }),
    })
    const model = api(
      [
        delta({ tool_calls: [part(0, '{"count"', 'set_layout'), part(1, '{oops', 'set_layout')] }),
        delta({ tool_calls: [part(0, ':4}')] }, 'tool_calls'),
      ],
      [delta({ content: 'Done.' }, 'stop')],
    )
    const env = { OPENAI_BASE_URL: 'http://localhost:11434/v1', AGENT_MODEL: 'local' }
    const { events, commands } = await run(provider(env, model.send))

    expect(commands).toEqual([call])
    expect(statuses(events)).toEqual(['running', 'done', 'running', 'failed'])
    expect(model.sent[1]?.messages).toMatchObject([
      { role: 'system' },
      { role: 'user' },
      { role: 'assistant', tool_calls: [{ id: 'c0' }, { id: 'c1' }] },
      { role: 'tool', tool_call_id: 'c0' },
      { role: 'tool', tool_call_id: 'c1', content: 'Error: arguments must be an object' },
    ])
  })
})

describe('providerFromEnv', () => {
  it('explains what is missing', () => {
    expect(providerFromEnv({})).toHaveProperty('reason')
    expect(providerFromEnv({ OPENAI_API_KEY: 'k' })).toHaveProperty('reason', expect.stringContaining('AGENT_MODEL'))
  })

  it('surfaces the API’s own error message', async () => {
    const send = (async () =>
      new Response('{"error":{"message":"invalid x-api-key"}}', { status: 401 })) as typeof fetch
    await expect(run(provider({ ANTHROPIC_API_KEY: 'bad' }, send))).rejects.toThrow('invalid x-api-key')
  })
})

describe('unfinished streams and unsafe settings', () => {
  it('runs no tool when an OpenAI stream breaks off', async () => {
    const part = { index: 0, id: 'c', function: { name: 'set_layout', arguments: '' } }
    const model = api([{ choices: [{ delta: { tool_calls: [part] } }] }])
    const env = { OPENAI_BASE_URL: 'http://localhost:11434/v1', AGENT_MODEL: 'local' }
    const { events, commands } = await run(provider(env, model.send))
    expect(commands).toEqual([])
    expect(events).toMatchObject([{ type: 'error' }])
  })

  it('will not send a key over plain http to another machine', () => {
    const env = { OPENAI_API_KEY: 'k', AGENT_MODEL: 'm', OPENAI_BASE_URL: 'http://example.com/v1' }
    expect(providerFromEnv(env)).toHaveProperty('reason', expect.stringContaining('https'))
  })
})

describe('key transport', () => {
  it.each(['http:example.com/v1', ' http://example.com/v1', 'not a url'])('rejects %j for both providers', (base) => {
    const openai = { OPENAI_API_KEY: 'k', AGENT_MODEL: 'm', OPENAI_BASE_URL: base }
    expect(providerFromEnv(openai)).toHaveProperty('reason')
    expect(providerFromEnv({ ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: base })).toHaveProperty('reason')
  })

  it('refuses to follow redirects', async () => {
    let init: RequestInit | undefined
    const send = (async (_url: unknown, options?: RequestInit) => ((init = options), new Response(''))) as typeof fetch
    await run(provider({ ANTHROPIC_API_KEY: 'k' }, send))
    expect(init?.redirect).toBe('error')
  })

  it('rejects an oversized line even when it is terminated', async () => {
    const send = (async () => new Response(`data: ${'x'.repeat(4_000_001)}\n`)) as typeof fetch
    await expect(run(provider({ ANTHROPIC_API_KEY: 'k' }, send))).rejects.toThrow('oversized')
  })
})

describe('stopping during a candle load', () => {
  const getCandles = () => {
    const tool = TOOLS.find((candidate) => candidate.name === 'get_candles')
    if (!tool) throw new Error('get_candles is missing')
    return tool
  }
  const never = <T>() => new Promise<T>(() => {})
  const market = { symbol: 'BTCUSDT', interval: '1h' }

  it('ends only the stopped caller of a shared load', async () => {
    const shared = never<never>()
    const stops = [new AbortController(), new AbortController()]
    let secondEnded = false
    const [first, second] = stops.map((stop) =>
      callTool(getCandles(), market, {
        bridge: { call: async () => null },
        candles: { fetchCandles: () => shared },
        signal: stop.signal,
      }),
    )
    void second?.finally(() => (secondEnded = true)).catch(() => {})
    stops[0]?.abort()
    await expect(first).rejects.toThrow()
    expect(secondEnded).toBe(false)
  })

  it('does not wait for the open chart either', async () => {
    const stop = new AbortController()
    const waiting = callTool(getCandles(), {}, {
      bridge: { call: () => never() },
      candles: { fetchCandles: async () => [] },
      signal: stop.signal,
    })
    stop.abort()
    await expect(waiting).rejects.toThrow()
  })
})

it('says where among the words each call of a turn came', async () => {
  let turns = 0
  const model: Provider = {
    name: 'anthropic',
    model: 'test',
    start: () => ({
      addResults: () => {},
      next: async (onText) => {
        turns += 1
        onText('Ab.')
        if (turns > 2) return { calls: [] }
        onText('Cd.')
        return { calls: [{ id: `c${turns}`, name: 'nope', args: {}, textAt: 3 }] }
      },
    }),
  }
  const { events } = await run(model)
  const places = events.flatMap((event) => (event.type === 'tool' && event.status === 'running' ? [event.at] : []))
  expect(places).toEqual([3, 9])
})
