import type { AgentStatus, ChatEvent, ChatMessage } from '@openview/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { latestOnly } from '../lib/latest'
import { useAgentAccounts, type AgentAccountsState } from './useAgentAccounts'
import { AGENT_CLIENT_ID } from './useAgentBridge'

export interface ToolStep {
  id: string
  name: string
  status: 'running' | 'done' | 'failed' | 'stopped'
  detail?: string
  /** How much of the reply had been written when the step began. */
  textEnd: number
}

export interface ChatEntry extends ChatMessage {
  id: number
  steps: ToolStep[]
  error?: string
  startedAt?: number
  /** Milliseconds the reply took, once it has ended. */
  duration?: number
}

export interface AgentChat {
  status: AgentStatus | null
  entries: ChatEntry[]
  busy: boolean
  send(text: string): void
  stop(): void
  accounts: AgentAccountsState
  clear(): void
}

/** Folds one streamed event into the assistant's reply. */
export function applyChatEvent(entry: ChatEntry, event: ChatEvent): ChatEntry {
  if (event.type === 'text') return { ...entry, text: entry.text + event.delta }
  if (event.type === 'error') return { ...entry, error: event.message }
  if (event.type !== 'tool') return entry
  const { id, name, status, detail, at } = event
  if (!entry.steps.some((step) => step.id === id)) {
    const step = { id, name, status, ...(detail ? { detail } : {}), textEnd: at ?? entry.text.length }
    return { ...entry, steps: [...entry.steps, step] }
  }
  return { ...entry, steps: entry.steps.map((step) => (step.id === id ? { ...step, status } : step)) }
}

/**
 * Parts a reply into what was said before each step and the answer after the
 * last one. A finished reply that ended on a step shows its last words as the
 * answer, so they are not hidden with the steps.
 */
export function splitReply(entry: ChatEntry, working: boolean): { notes: string[]; answer: string } {
  const notes = entry.steps.map((step, i) => entry.text.slice(entry.steps[i - 1]?.textEnd ?? 0, step.textEnd).trim())
  let answer = entry.text.slice(entry.steps.at(-1)?.textEnd ?? 0).trim()
  if (!answer && !working) {
    const last = notes.findLastIndex((note) => note !== '')
    if (last >= 0) {
      answer = notes[last] ?? ''
      notes[last] = ''
    }
  }
  return { notes, answer }
}

/** `8s`, or `2m 5s`. */
export function formatDuration(milliseconds: number): string {
  const seconds = Math.max(1, Math.round(milliseconds / 1000))
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

/** A reply that has ended cannot still be working on something. */
export function settleSteps(entry: ChatEntry): ChatEntry {
  const steps = entry.steps.map((step) => (step.status === 'running' ? { ...step, status: 'stopped' as const } : step))
  return { ...entry, steps }
}

/** The conversation behind the chat panel; it outlives the panel being closed. */
export function useAgentChat(): AgentChat {
  const [status, setStatus] = useState<AgentStatus | null>(null)
  const [entries, setEntries] = useState<ChatEntry[]>([])
  const [busy, setBusy] = useState(false)
  const running = useRef<AbortController | null>(null)
  const nextId = useRef(0)

  const [newest] = useState(latestOnly)

  const refresh = useCallback(() => {
    const current = newest()
    void fetch('/api/agent/status')
      .then((response) => response.json() as Promise<AgentStatus>)
      .then((value) => {
        if (current()) setStatus('enabled' in value ? value : { enabled: false, reason: 'Unavailable.' })
      })
      .catch(() => {
        if (current()) setStatus({ enabled: false, reason: 'The server cannot be reached.' })
      })
  }, [newest])
  const accounts = useAgentAccounts(refresh)

  useEffect(() => {
    refresh()
    return () => running.current?.abort()
  }, [refresh])

  async function send(text: string) {
    if (running.current || text.trim() === '') return
    const controller = new AbortController()
    running.current = controller
    setBusy(true)
    const question: ChatEntry = { id: (nextId.current += 1), role: 'user', text: text.trim(), steps: [] }
    // Monotonic, so a change of the system clock cannot skew the duration.
    const startedAt = performance.now()
    let reply: ChatEntry = { id: (nextId.current += 1), role: 'assistant', text: '', steps: [], startedAt }
    const history = [...entries, question].map(({ role, text: body }) => ({ role, text: body || 'Done.' }))
    setEntries((current) => [...current, question, reply])

    const update = (next: ChatEntry) => {
      reply = next
      setEntries((current) => current.map((entry) => (entry.id === next.id ? next : entry)))
    }
    try {
      const response = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // Refused if something else now answers than what the panel shows.
        body: JSON.stringify({
          client: AGENT_CLIENT_ID,
          provider: status?.enabled ? status.provider : undefined,
          messages: history,
        }),
        signal: controller.signal,
      })
      if (!response.ok || !response.body) {
        if (response.status === 409) refresh()
        const body = (await response.json().catch(() => null)) as { message?: string } | null
        throw new Error(body?.message ?? `The server answered ${response.status}`)
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        const lines = (buffer + value).split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) update(applyChatEvent(reply, JSON.parse(line) as ChatEvent))
      }
    } catch (error) {
      const message = controller.signal.aborted ? 'Stopped.' : error instanceof Error ? error.message : 'Failed'
      update({ ...reply, error: message })
    } finally {
      update({ ...settleSteps(reply), duration: performance.now() - startedAt })
      // Clearing the chat may already have started a new exchange.
      if (running.current === controller) {
        running.current = null
        setBusy(false)
      }
    }
  }

  return {
    status,
    entries,
    busy,
    accounts,
    send: (text) => void send(text),
    stop: () => running.current?.abort(),
    clear() {
      running.current?.abort()
      running.current = null
      setBusy(false)
      setEntries([])
    },
  }
}
