import type { AgentStatus, ChatEvent, ChatMessage } from '@openview/shared'
import { useCallback, useEffect, useRef, useState } from 'react'
import { latestOnly } from '../lib/latest'
import { useAgentAccounts, type AgentAccountsState } from './useAgentAccounts'
import { AGENT_CLIENT_ID } from './useAgentBridge'

export interface ToolStep {
  id: string
  name: string
  status: 'running' | 'done' | 'failed' | 'stopped'
}

export interface ChatEntry extends ChatMessage {
  id: number
  steps: ToolStep[]
  error?: string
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
  const step = { id: event.id, name: event.name, status: event.status }
  const known = entry.steps.some((s) => s.id === step.id)
  return { ...entry, steps: known ? entry.steps.map((s) => (s.id === step.id ? step : s)) : [...entry.steps, step] }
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
    let reply: ChatEntry = { id: (nextId.current += 1), role: 'assistant', text: '', steps: [] }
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
      update(settleSteps(reply))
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
