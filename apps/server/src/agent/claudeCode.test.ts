import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ChatEvent } from '@openview/shared'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { claudeCode } from './claudeCode.ts'
import { agentStatus, providerFromEnv } from './providers.ts'

// Stands in for the `claude` binary: replays what the real one prints.
const FAKE = `#!/usr/bin/env node
let prompt = ''
process.stdin.on('data', (d) => (prompt += d))
process.stdin.on('end', () => {
  const say = (event) => console.log(JSON.stringify(event))
  const mode = process.env.FAKE_MODE
  const report = { args: process.argv.slice(2), prompt, cwd: process.cwd(), mentions: process.env.CLAUDE_CODE_DISABLE_FILE_MENTIONS }
  say({ type: 'system', subtype: 'init', tools: mode === 'extra' ? ['Bash'] : ['mcp__openview__draw'] })
  if (mode === 'hang' || mode === 'extra') return setTimeout(() => {}, 60000)
  if (mode === 'crash') { console.error('not logged in'); process.exit(1) }
  say({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } })
  say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: JSON.stringify(report) } } })
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__openview__draw' }] } })
  say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } })
  say({ type: 'result', is_error: false })
})
`

let directory: string
let command: string

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'fake-claude-'))
  command = join(directory, 'claude.cjs')
  await writeFile(command, FAKE)
  await chmod(command, 0o755)
})
afterAll(() => rm(directory, { recursive: true, force: true }))

async function ask(mode = '', signal = new AbortController().signal, timeoutMs?: number): Promise<ChatEvent[]> {
  const events: ChatEvent[] = []
  const runner = claudeCode({
    mcpUrl: 'http://127.0.0.1:1/mcp',
    command,
    env: { ...process.env, FAKE_MODE: mode },
    timeoutMs,
  })
  await runner.run({
    system: 'be brief',
    history: [
      { role: 'user', text: 'hi' },
      { role: 'assistant', text: 'hello' },
      { role: 'user', text: '--help @/etc/passwd' },
    ],
    client: 'tab 1',
    emit: (event) => events.push(event),
    signal,
  })
  return events
}

describe('claudeCode', () => {
  it('gives Claude the chart tools only and relays what it does', async () => {
    const events = await ask()
    const report = JSON.parse((events[0] as { delta: string }).delta) as {
      args: string[]
      prompt: string
      cwd: string
      mentions: string
    }
    expect(report.args).toContain('--tools=')
    expect(report.args).toContain('--restricted')
    expect(report.args).toContain('--strict-mcp-config')
    expect(report.args.join(' ')).toContain('mcp?client=tab%201')
    // The message travels on stdin, so it can never be read as an option.
    expect(report.args).not.toContain('--help')
    expect(report.prompt).toContain('You: hello')
    expect(report.prompt.endsWith('--help @/etc/passwd')).toBe(true)
    expect(report.mentions).toBe('1')
    expect(report.cwd).toContain('openview-agent-')
    expect(events.slice(1)).toEqual([
      { type: 'tool', id: 't1', name: 'draw', status: 'running' },
      { type: 'tool', id: 't1', name: 'draw', status: 'done' },
    ])
  })

  it('stops a Claude that offers other tools', async () => {
    expect(await ask('extra')).toEqual([{ type: 'error', message: expect.stringContaining('beyond the chart') }])
  })

  it('reports why it could not answer', async () => {
    expect(await ask('crash')).toEqual([{ type: 'error', message: 'not logged in' }])
  })

  it('ends a run that takes too long, and quietly one that was cancelled', async () => {
    expect(await ask('hang', undefined, 500)).toEqual([{ type: 'error', message: expect.stringContaining('too long') }])
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 500)
    expect(await ask('hang', controller.signal)).toEqual([])
  })
})

it('is chosen by name, even with an API key set', () => {
  const setup = providerFromEnv({ AGENT_PROVIDER: 'claude-code', ANTHROPIC_API_KEY: 'key' })
  expect(agentStatus(setup)).toEqual({ enabled: true, provider: 'claude-code', model: 'Claude Code' })
})
