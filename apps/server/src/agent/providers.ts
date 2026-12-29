/**
 * Streaming tool-calling conversations with the two common model APIs, using
 * `fetch` so no SDK is needed.
 */
import type { AgentStatus, ChatMessage } from '@openview/shared'
import { claudeCode, type Runner } from './claudeCode.ts'

export interface ToolSpec {
  name: string
  description: string
  inputSchema: object
}

export interface ToolCall {
  id: string
  name: string
  /** Parsed JSON arguments; `null` when the model wrote invalid JSON. */
  args: unknown
  /** How much of this turn's text came before the call. */
  textAt?: number
}

export interface Turn {
  calls: ToolCall[]
  /** Set when the reply ended for a reason the user should hear about. */
  problem?: string
}

export interface Conversation {
  next(onText: (delta: string) => void, signal: AbortSignal): Promise<Turn>
  addResults(results: { id: string; text: string; isError: boolean }[]): void
}

export interface Provider {
  name: 'anthropic' | 'openai' | 'chatgpt'
  model: string
  start(system: string, history: ChatMessage[], tools: ToolSpec[]): Conversation
}

export type ProviderSetup = { provider: Provider } | { runner: Runner } | { reason: string }

type Fetch = typeof fetch
type Json = Record<string, unknown>

const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-6'
const MAX_TOKENS = 16_000
const MAX_LINE = 4_000_000
const OVERSIZED = 'The model API sent an oversized line.'
const CUT_OFF = 'The reply was cut off at the length limit.'
const UNFINISHED = 'The model stream ended before the reply finished.'

/** A key must not cross the network unencrypted. */
function exposesKey(base: string): boolean {
  // Judge the URL as `fetch` will read it, not as it was typed.
  try {
    const { protocol, hostname } = new URL(base)
    return protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(hostname)
  } catch {
    return true
  }
}

/** Picks a provider from the environment; keys never leave the server. */
export function providerFromEnv(env: NodeJS.ProcessEnv, send: Fetch = fetch, mcpUrl = ''): ProviderSetup {
  // Asked for by name, so it wins over any key that happens to be set.
  if (env.AGENT_PROVIDER === 'claude-code') {
    return { runner: claudeCode({ mcpUrl, model: env.AGENT_MODEL, env }) }
  }
  if (env.ANTHROPIC_API_KEY) {
    const base = env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com'
    const model = env.AGENT_MODEL || DEFAULT_ANTHROPIC_MODEL
    if (exposesKey(base)) return { reason: 'Use https for ANTHROPIC_BASE_URL: the key would be sent in the clear.' }
    return { provider: anthropic(base.replace(/\/+$/, ''), env.ANTHROPIC_API_KEY, model, send) }
  }
  if (env.OPENAI_API_KEY || env.OPENAI_BASE_URL) {
    if (!env.AGENT_MODEL) return { reason: 'Set AGENT_MODEL to the model your OpenAI-compatible endpoint serves.' }
    const base = env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
    if (env.OPENAI_API_KEY && exposesKey(base)) {
      return { reason: 'Use https for OPENAI_BASE_URL: the key would be sent in the clear.' }
    }
    return { provider: openai(base.replace(/\/+$/, ''), env.OPENAI_API_KEY, env.AGENT_MODEL, send) }
  }
  return { reason: 'No model is configured.' }
}

export function agentStatus(setup: ProviderSetup): AgentStatus {
  if ('reason' in setup) return { enabled: false, reason: setup.reason }
  const { name, model } = 'runner' in setup ? setup.runner : setup.provider
  return { enabled: true, provider: name, model }
}

/** The `data:` payloads of a server-sent event stream. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<Json> {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    // Leaving the loop by throwing also cancels the stream.
    if (buffer.length > MAX_LINE) throw new Error(OVERSIZED)
    for (const line of lines) {
      if (line.length > MAX_LINE) throw new Error(OVERSIZED)
      const data = line.startsWith('data:') ? line.slice(5).trim() : ''
      if (data && data !== '[DONE]') yield JSON.parse(data) as Json
    }
  }
}

async function post(send: Fetch, url: string, headers: Record<string, string>, body: Json, signal: AbortSignal) {
  const response = await send(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
    // A redirect could carry the key to another host, or onto plain http.
    redirect: 'error',
  })
  if (!response.ok || !response.body) {
    // The provider's own message says what to fix (bad key, unknown model, quota).
    const detail = await response.text().catch(() => '')
    let message = detail
    try {
      message = (JSON.parse(detail) as { error?: { message?: string } }).error?.message ?? detail
    } catch {
      // Not JSON: show it as it is.
    }
    throw new Error(`The model API answered ${response.status}: ${message.slice(0, 300)}`)
  }
  return response.body
}

export function parseArgs(json: string): unknown {
  try {
    return json.trim() === '' ? {} : JSON.parse(json)
  } catch {
    return null
  }
}

function anthropic(base: string, key: string, model: string, send: Fetch): Provider {
  return {
    name: 'anthropic',
    model,
    start(system, history, tools) {
      const messages: Json[] = history.map((m) => ({ role: m.role, content: m.text }))
      const specs = tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }))
      return {
        async next(onText, signal) {
          const body = await post(
            send,
            `${base}/v1/messages`,
            { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
            {
              model,
              max_tokens: MAX_TOKENS,
              system,
              messages,
              tools: specs,
              stream: true,
              cache_control: { type: 'ephemeral' },
            },
            signal,
          )
          // Blocks are replayed exactly, thinking signatures included.
          const blocks: Json[] = []
          const inputs = new Map<number, string>()
          let stop = ''
          let written = 0
          const starts = new Map<number, number>()
          for await (const event of sseData(body)) {
            const index = event.index as number
            if (event.type === 'content_block_start') {
              blocks[index] = { ...(event.content_block as Json) }
              starts.set(index, written)
            } else if (event.type === 'content_block_delta') {
              const delta = event.delta as Record<string, string>
              const block = blocks[index]
              if (!block) continue
              if (delta.type === 'text_delta') {
                block.text = `${String(block.text ?? '')}${delta.text}`
                written += delta.text?.length ?? 0
                onText(delta.text ?? '')
              } else if (delta.type === 'input_json_delta') {
                inputs.set(index, (inputs.get(index) ?? '') + (delta.partial_json ?? ''))
              } else if (delta.type === 'thinking_delta') {
                block.thinking = `${String(block.thinking ?? '')}${delta.thinking}`
              } else if (delta.type === 'signature_delta') {
                block.signature = delta.signature
              }
            } else if (event.type === 'message_delta') {
              stop = (event.delta as { stop_reason?: string }).stop_reason ?? stop
            } else if (event.type === 'error') {
              throw new Error((event.error as { message?: string }).message ?? 'The model stream failed')
            }
          }

          const calls: ToolCall[] = []
          blocks.forEach((block, index) => {
            if (block.type !== 'tool_use') return
            const args = parseArgs(inputs.get(index) ?? '')
            block.input = args ?? {}
            calls.push({ id: String(block.id), name: String(block.name), args, textAt: starts.get(index) })
          })
          messages.push({ role: 'assistant', content: blocks.filter(Boolean) })
          // Tool calls in a cut-off reply may be incomplete, so none are run.
          if (stop === 'tool_use') return { calls }
          if (stop === 'max_tokens') return { calls: [], problem: CUT_OFF }
          if (stop === 'refusal') return { calls: [], problem: 'The model declined to continue.' }
          return stop ? { calls: [] } : { calls: [], problem: UNFINISHED }
        },
        addResults(results) {
          messages.push({
            role: 'user',
            content: results.map((r) => ({
              type: 'tool_result',
              tool_use_id: r.id,
              content: r.text,
              ...(r.isError ? { is_error: true } : {}),
            })),
          })
        },
      }
    },
  }
}

function openai(base: string, key: string | undefined, model: string, send: Fetch): Provider {
  return {
    name: 'openai',
    model,
    start(system, history, tools) {
      const messages: Json[] = [
        { role: 'system', content: system },
        ...history.map((m) => ({ role: m.role, content: m.text })),
      ]
      const specs = tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.inputSchema },
      }))
      return {
        async next(onText, signal) {
          const body = await post(
            send,
            `${base}/chat/completions`,
            key ? { authorization: `Bearer ${key}` } : {},
            { model, messages, tools: specs, stream: true },
            signal,
          )
          let text = ''
          let stop = ''
          const pending: { id: string; name: string; json: string; textAt: number }[] = []
          for await (const event of sseData(body)) {
            const choice = (event.choices as Json[] | undefined)?.[0]
            if (!choice) continue
            const delta = (choice.delta ?? {}) as {
              content?: string | null
              tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[]
            }
            if (delta.content) {
              text += delta.content
              onText(delta.content)
            }
            for (const part of delta.tool_calls ?? []) {
              const slot = (pending[part.index ?? 0] ??= { id: '', name: '', json: '', textAt: text.length })
              slot.id ||= part.id ?? ''
              slot.name ||= part.function?.name ?? ''
              slot.json += part.function?.arguments ?? ''
            }
            if (typeof choice.finish_reason === 'string') stop = choice.finish_reason
          }

          // Some local servers report `stop` even when they asked for tools.
          // A missing reason means the stream broke off, so nothing is run.
          const finished = stop === 'tool_calls' || stop === 'stop'
          const calls = finished ? pending.filter(Boolean) : []
          calls.forEach((call, i) => (call.id ||= `call_${messages.length}_${i}`))
          messages.push({
            role: 'assistant',
            content: text || null,
            ...(calls.length > 0
              ? {
                  tool_calls: calls.map((c) => ({
                    id: c.id,
                    type: 'function',
                    function: { name: c.name, arguments: c.json || '{}' },
                  })),
                }
              : {}),
          })
          return {
            calls: calls.map((c) => ({ id: c.id, name: c.name, args: parseArgs(c.json), textAt: c.textAt })),
            ...(finished ? {} : { problem: stop === 'length' ? CUT_OFF : UNFINISHED }),
          }
        },
        addResults(results) {
          for (const r of results) {
            messages.push({ role: 'tool', tool_call_id: r.id, content: r.isError ? `Error: ${r.text}` : r.text })
          }
        },
      }
    },
  }
}
