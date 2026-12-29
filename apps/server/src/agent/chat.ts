import type { ChatEvent, ChatMessage } from '@openview/shared'
import { describeCall } from './describe.ts'
import type { Provider } from './providers.ts'
import { callTool, TOOLS, type ToolContext } from './tools.ts'

const MAX_STEPS = 24

export const SYSTEM_PROMPT = `You are the trading assistant built into OpenView, a charting app. You and the user work on the same screen: your tool calls change what they see.

Do what they ask with the tools instead of explaining how to do it. Look before you act: get_workspace shows what is open, and read candles before drawing or judging a market. Pass the symbol you analysed when drawing. Only remove or change the user's own things when they ask.

Reply briefly. The panel shows markdown: short paragraphs, **bold** for the figures that matter, a list or a small table when comparing several things, no large headings. Say what you did and the key numbers. Levels and patterns are observations, not financial advice, and you cannot place trades.`

/** Lets the model work with the chart until it has nothing left to do. */
export async function runChat(options: {
  provider: Provider
  history: ChatMessage[]
  context: ToolContext
  emit: (event: ChatEvent) => void
  signal: AbortSignal
}): Promise<void> {
  const { provider, history, context, emit, signal } = options
  const conversation = provider.start(SYSTEM_PROMPT, history, TOOLS)

  let written = 0
  for (let step = 0; step < MAX_STEPS; step += 1) {
    const before = written
    const turn = await conversation.next((delta) => {
      written += delta.length
      emit({ type: 'text', delta })
    }, signal)
    if (turn.problem) emit({ type: 'error', message: turn.problem })
    if (turn.calls.length === 0) return

    const results = []
    // One at a time: a chart switch has to land before the drawing on it.
    for (const call of turn.calls) {
      // Pressing Stop must not leave later actions running.
      signal.throwIfAborted()
      emit({
        type: 'tool',
        id: call.id,
        name: call.name,
        status: 'running',
        detail: describeCall(call.args),
        // Its place among the words, which all arrived before the call runs.
        ...(call.textAt === undefined ? {} : { at: before + call.textAt }),
      })
      let text: string
      let isError = false
      try {
        const tool = TOOLS.find((candidate) => candidate.name === call.name)
        if (!tool) throw new Error(`Unknown tool ${call.name}`)
        text = JSON.stringify((await callTool(tool, call.args, context)) ?? null)
      } catch (error) {
        text = error instanceof Error ? error.message : 'The tool failed'
        isError = true
      }
      results.push({ id: call.id, text, isError })
      emit({ type: 'tool', id: call.id, name: call.name, status: isError ? 'failed' : 'done' })
    }
    conversation.addResults(results)
  }
  emit({ type: 'error', message: 'Stopped after many steps. Say "continue" to carry on.' })
}
