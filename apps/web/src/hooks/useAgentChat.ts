import type { AgentStatus, ChatEvent, ChatMessage } from '@openview/shared'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { changeJournal, type Change, type Reverted } from '../data/agentUndo'
import type { Pointed } from '../data/pointing'
import { createChatStore, type SavedChat } from '../data/chatStore'
import { randomId } from '../lib/id'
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
  /** What the reply changed on screen, kept so it can be taken back. */
  changes?: Change[]
  /** What the user pointed at when asking. */
  about?: Pointed
  /** Set once taken back: what happened. */
  undone?: string
}

export interface AgentChat {
  status: AgentStatus | null
  entries: ChatEntry[]
  busy: boolean
  send(text: string, about?: Pointed): void
  stop(): void
  accounts: AgentAccountsState
  /** Starts a new chat; the one left behind stays in the history. */
  clear(): void
  saved: SavedChat[]
  chatId: string
  open(id: string): void
  remove(id: string): void
  markUndone(entryId: number, result: Reverted): void
}

function browserChatStore() {
  try {
    return createChatStore(window.localStorage)
  } catch {
    return createChatStore(null)
  }
}

export function describeUndo({ undone, kept }: Reverted): string {
  if (undone === 0) return 'Nothing to undo: it has all changed since.'
  return kept === 0 ? 'Undone.' : 'Undone, except what has changed since.'
}

/** An entry as the model reads it. */
export function messageText({ text, about }: Pick<ChatEntry, 'text' | 'about'>): string {
  if (about) return `${text}\n\n[The user pointed at ${about.context}]`
  return text || 'Done.'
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
  const [store] = useState(browserChatStore)
  const [start] = useState(() => {
    const current = store.current()
    return store.list().find((chat) => chat.id === current) ?? { id: randomId(), entries: [] }
  })
  const [chatId, setChatId] = useState(start.id)
  const saved = useSyncExternalStore(store.subscribe, store.list)
  const [entries, setEntries] = useState<ChatEntry[]>(start.entries)
  const [busy, setBusy] = useState(false)
  const running = useRef<AbortController | null>(null)
  const lastId = useRef(0)
  // Unique across reloads and saved chats.
  const newId = () => (lastId.current = Math.max(lastId.current + 1, Date.now()))

  useEffect(() => store.setCurrent(chatId), [chatId, store])
  useEffect(() => {
    if (!busy) store.save(chatId, entries)
  }, [busy, chatId, entries, store])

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

  async function send(text: string, about?: Pointed) {
    if (running.current || text.trim() === '') return
    const controller = new AbortController()
    running.current = controller
    setBusy(true)
    // Above any loaded from history, even if the clock has gone back since.
    lastId.current = entries.reduce((highest, entry) => Math.max(highest, entry.id), lastId.current)
    const question: ChatEntry = { id: newId(), role: 'user', text: text.trim(), steps: [], ...(about ? { about } : {}) }
    // Monotonic, so a change of the system clock cannot skew the duration.
    const startedAt = performance.now()
    let reply: ChatEntry = { id: newId(), role: 'assistant', text: '', steps: [], startedAt }
    const history = [...entries, question].map((entry) => ({ role: entry.role, text: messageText(entry) }))
    setEntries((current) => [...current, question, reply])
    // Kept at once, so a reload during the answer does not lose the question.
    store.save(chatId, [...entries, question])
    changeJournal.begin()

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
      // Leaving the chat may already have started a new exchange.
      const changes = running.current === controller ? changeJournal.end() : []
      update({
        ...settleSteps(reply),
        duration: performance.now() - startedAt,
        ...(changes.length === 0 ? {} : { changes }),
      })
      if (running.current === controller) {
        running.current = null
        setBusy(false)
      }
    }
  }

  /** Ends any reply in progress and keeps what it had got to. */
  function leave() {
    if (!running.current) return
    running.current.abort()
    running.current = null
    setBusy(false)
    const changes = changeJournal.end()
    store.save(
      chatId,
      entries.map((entry, i) =>
        i === entries.length - 1 && entry.role === 'assistant'
          ? { ...settleSteps(entry), error: 'Stopped.', ...(changes.length === 0 ? {} : { changes }) }
          : entry,
      ),
    )
  }

  function show(id: string, next: ChatEntry[]) {
    leave()
    setChatId(id)
    setEntries(next)
  }

  return {
    status,
    entries,
    busy,
    accounts,
    send: (text, about) => void send(text, about),
    stop: () => running.current?.abort(),
    clear() {
      if (entries.length > 0) show(randomId(), [])
    },
    saved,
    chatId,
    open(id) {
      const chat = store.list().find((other) => other.id === id)
      if (chat && id !== chatId) show(chat.id, chat.entries)
    },
    remove(id) {
      // Left first, so ending its reply cannot save it again.
      if (id === chatId) show(randomId(), [])
      store.remove(id)
    },
    markUndone(entryId, result) {
      setEntries((current) =>
        current.map((entry) => (entry.id === entryId ? { ...entry, undone: describeUndo(result) } : entry)),
      )
    },
  }
}
