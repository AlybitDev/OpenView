/** The Responses API, paid for by the signed-in user's ChatGPT plan. */
import { accountKey, RESOURCE, type ChatGptAuth } from './chatgptAuth.ts'
import { parseArgs, sseData, type Provider, type ToolCall } from './providers.ts'

type Json = Record<string, unknown>

export interface Model {
  id: string
  name: string
}

const USAGE_LINK = 'https://chatgpt.com/settings/usage'

function explain(status: number, body: string): string {
  let code = ''
  let message = body
  try {
    const parsed = JSON.parse(body) as { error?: { code?: string; message?: string }; detail?: string }
    code = parsed.error?.code ?? ''
    message = parsed.error?.message ?? parsed.detail ?? body
  } catch {
    // Not JSON: show it as it is.
  }
  return describe(code, `ChatGPT answered ${status}: ${message.slice(0, 300)}`)
}

function describe(code: string, fallback: string): string {
  if (code === 'subscription_sharing_usage_limit_exceeded') return `You've reached a ChatGPT usage limit. See ${USAGE_LINK}`
  if (code === 'subscription_sharing_user_not_eligible') return 'This ChatGPT account cannot use its plan in other apps.'
  return fallback
}

export async function listModels(auth: ChatGptAuth, send: typeof fetch = fetch): Promise<Model[]> {
  const response = await send(`${RESOURCE}/models`, {
    headers: { authorization: `Bearer ${await auth.accessToken()}` },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(explain(response.status, await response.text().catch(() => '')))
  const { models } = (await response.json()) as { models?: { slug: string; display_name?: string; visibility?: string }[] }
  return (models ?? [])
    .filter((model) => model.visibility === 'list')
    .map((model) => ({ id: model.slug, name: model.display_name ?? model.slug }))
}

export function chatGptProvider(auth: ChatGptAuth, model: string, send: typeof fetch = fetch): Provider {
  return {
    name: 'chatgpt',
    model,
    start(system, history, tools) {
      // The whole exchange goes to the account it started on, or nowhere.
      const account = auth.account()
      const owner = account && accountKey(account)
      const input: Json[] = history.map((m) => ({ role: m.role, content: m.text }))
      // This route takes functions inside a namespace, not on their own.
      const specs = [
        {
          type: 'namespace',
          name: 'openview',
          description: 'Read and change the charts the user has open.',
          tools: tools.map((t) => ({
            type: 'function',
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
            strict: false,
          })),
        },
      ]
      return {
        async next(onText, signal) {
          const response = await send(`${RESOURCE}/responses`, {
            method: 'POST',
            headers: { authorization: `Bearer ${await auth.accessToken(owner)}`, 'content-type': 'application/json' },
            // Nothing is stored upstream, so the whole exchange is sent each time.
            body: JSON.stringify({
              model,
              instructions: system,
              input,
              tools: specs,
              store: false,
              stream: true,
              include: ['reasoning.encrypted_content'],
            }),
            signal,
            redirect: 'error',
          })
          if (!response.ok || !response.body) {
            throw new Error(explain(response.status, await response.text().catch(() => '')))
          }
          const calls: ToolCall[] = []
          let completed = false
          let written = 0
          for await (const event of sseData(response.body)) {
            if (event.type === 'response.output_text.delta' || event.type === 'response.refusal.delta') {
              const delta = String(event.delta ?? '')
              written += delta.length
              onText(delta)
            } else if (event.type === 'response.output_item.done') {
              const item = event.item as Json
              input.push(item)
              if (item.type === 'function_call') {
                const args = parseArgs(String(item.arguments ?? ''))
                calls.push({ id: String(item.call_id), name: String(item.name), args, textAt: written })
              }
            } else if (event.type === 'response.completed') {
              completed = true
            } else if (event.type === 'response.failed' || event.type === 'error') {
              const failed = (event.response as { error?: Json } | undefined)?.error ?? (event.error as Json) ?? event
              throw new Error(describe(String(failed.code ?? ''), String(failed.message ?? 'The model stream failed')))
            } else if (event.type === 'response.incomplete') {
              return { calls: [], problem: 'The reply was cut off.' }
            }
          }
          // Tool calls from a broken stream may be incomplete, so none are run.
          return completed ? { calls } : { calls: [], problem: 'The model stream ended before the reply finished.' }
        },
        addResults(results) {
          for (const result of results) {
            input.push({ type: 'function_call_output', call_id: result.id, output: result.text })
          }
        },
      }
    },
  }
}
