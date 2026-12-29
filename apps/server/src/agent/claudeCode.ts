/**
 * The chat panel answered by the Claude Code installed on this machine, using
 * its own login. Claude Code runs the tool loop itself and reaches the charts
 * through our MCP endpoint, so this only starts it and translates its output.
 *
 * Messages can come from other machines, so it gets the chart tools and nothing
 * else: no built-in tools, no settings, and no `@file` mentions, which would
 * otherwise read files into the prompt even with every tool removed.
 */
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { ChatEvent, ChatMessage } from '@openview/shared'
import { describeCall } from './describe.ts'

const TOOL_PREFIX = 'mcp__openview__'
const MAX_RUNS = 2
const TIMEOUT_MS = 5 * 60_000
const KILL_AFTER_MS = 3_000

export interface Runner {
  name: 'claude-code'
  model: string
  run(options: {
    system: string
    history: ChatMessage[]
    /** Names this run at the MCP endpoint, which ties it to the tab that asked. */
    run: string
    emit: (event: ChatEvent) => void
    signal: AbortSignal
  }): Promise<void>
}

/** The conversation as one prompt: nothing is kept between runs. */
function transcript(history: ChatMessage[]): string {
  const last = history.at(-1)?.text ?? ''
  const earlier = history.slice(0, -1).map((m) => `${m.role === 'user' ? 'User' : 'You'}: ${m.text}`)
  if (earlier.length === 0) return last
  return `Our conversation so far:\n${earlier.join('\n')}\n\nThe user's new message:\n${last}`
}

interface Block {
  type?: string
  id?: string
  name?: string
  tool_use_id?: string
  input?: unknown
  is_error?: boolean
}

interface CliEvent {
  type?: string
  subtype?: string
  tools?: string[]
  mcp_servers?: { name?: string; status?: string }[]
  event?: { type?: string; content_block?: Block; delta?: { type?: string; text?: string } }
  message?: { content?: Block[] | string }
  is_error?: boolean
  result?: string
}

export function claudeCode(options: {
  /** Where Claude Code reaches this server's MCP endpoint. */
  mcpUrl: string
  model?: string
  command?: string
  env?: NodeJS.ProcessEnv
  timeoutMs?: number
}): Runner {
  const { mcpUrl, model, command = 'claude', env = process.env, timeoutMs = TIMEOUT_MS } = options
  let running = 0

  return {
    name: 'claude-code',
    model: model || 'Claude Code',
    async run({ system, history, run, emit, signal }) {
      if (!mcpUrl) {
        emit({ type: 'error', message: 'Claude Code needs HOST to be 127.0.0.1 or 0.0.0.0 to reach the charts.' })
        return
      }
      if (running >= MAX_RUNS) {
        emit({ type: 'error', message: 'The assistant is busy with other requests. Try again in a moment.' })
        return
      }
      running += 1
      let directory: string | undefined
      try {
        directory = await mkdtemp(join(tmpdir(), 'openview-agent-'))
        signal.throwIfAborted()
        const url = `${mcpUrl}?run=${encodeURIComponent(run)}`
        const args = [
          '--print',
          '--output-format=stream-json',
          '--verbose',
          '--include-partial-messages',
          '--no-session-persistence',
          '--restricted',
          '--tools=',
          '--strict-mcp-config',
          `--mcp-config=${JSON.stringify({ mcpServers: { openview: { type: 'http', url } } })}`,
          '--allowedTools=mcp__openview',
          '--setting-sources=',
          '--disable-slash-commands',
          '--no-chrome',
          '--permission-prompts=none',
          `--system-prompt=${system}`,
          ...(model ? [`--model=${model}`] : []),
        ]
        const child = spawn(command, args, {
          cwd: directory,
          env: {
            ...env,
            CLAUDE_CODE_DISABLE_ATTACHMENTS: '1',
            CLAUDE_CODE_DISABLE_FILE_MENTIONS: '1',
            CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
            CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
          },
          stdio: ['pipe', 'pipe', 'pipe'],
        })

        let failure = ''
        let stderr = ''
        let finished = false
        let wrote = false
        const names = new Map<string, string>()
        let kill: NodeJS.Timeout | undefined
        const stop = (reason = '') => {
          failure ||= reason
          child.kill('SIGTERM')
          kill ??= setTimeout(() => child.kill('SIGKILL'), KILL_AFTER_MS)
        }
        const abort = () => stop()
        signal.addEventListener('abort', abort, { once: true })
        const timeout = setTimeout(() => stop('The assistant took too long and was stopped.'), timeoutMs)

        const handle = (line: string) => {
          let event: CliEvent
          try {
            event = JSON.parse(line) as CliEvent
          } catch {
            return
          }
          if (failure) return
          if (event.type === 'system' && event.subtype === 'init') {
            // Refuse to go on if this version hands out more than asked for.
            if (event.tools?.some((tool) => !tool.startsWith(TOOL_PREFIX))) {
              stop('Claude Code offered tools beyond the chart, so it was stopped.')
            } else if (event.mcp_servers?.some((server) => server.status === 'failed')) {
              stop('Claude Code could not reach the charts.')
            }
          } else if (event.type === 'stream_event') {
            const inner = event.event
            if (inner?.type === 'content_block_start' && inner.content_block?.type === 'text') {
              if (wrote) emit({ type: 'text', delta: '\n\n' })
            } else if (inner?.delta?.type === 'text_delta' && inner.delta.text) {
              wrote = true
              emit({ type: 'text', delta: inner.delta.text })
            }
          } else if (event.type === 'assistant' || event.type === 'user') {
            const content = event.message?.content
            for (const block of Array.isArray(content) ? content : []) {
              if (block.type === 'tool_use' && block.id && block.name) {
                const name = block.name.replace(TOOL_PREFIX, '')
                names.set(block.id, name)
                emit({ type: 'tool', id: block.id, name, status: 'running', detail: describeCall(block.input) })
              } else if (block.type === 'tool_result' && block.tool_use_id) {
                const name = names.get(block.tool_use_id)
                if (!name) continue
                emit({ type: 'tool', id: block.tool_use_id, name, status: block.is_error ? 'failed' : 'done' })
              }
            }
          } else if (event.type === 'result') {
            finished = true
            if (event.is_error) failure = event.result?.slice(0, 300) || 'Claude Code could not answer.'
          }
        }

        createInterface({ input: child.stdout }).on('line', handle)
        child.stderr.on('data', (chunk: Buffer) => {
          stderr = `${stderr}${chunk.toString()}`.slice(-300)
        })
        // It may exit before reading; its exit code says why.
        child.stdin.on('error', () => {})
        child.stdin.end(transcript(history))

        const code = await new Promise<number | null>((resolve, reject) => {
          child.on('error', (error: NodeJS.ErrnoException) =>
            reject(error.code === 'ENOENT' ? new Error(`Could not start "${command}": Claude Code must be installed and on the server's PATH.`) : error),
          )
          child.on('close', resolve)
        }).finally(() => {
          clearTimeout(timeout)
          clearTimeout(kill)
          signal.removeEventListener('abort', abort)
        })
        if (signal.aborted) return
        if (!failure && !finished) failure = stderr.trim() || `Claude Code stopped unexpectedly (${String(code)}).`
        if (failure) emit({ type: 'error', message: failure })
      } finally {
        running -= 1
        if (directory) await rm(directory, { recursive: true, force: true })
      }
    },
  }
}
