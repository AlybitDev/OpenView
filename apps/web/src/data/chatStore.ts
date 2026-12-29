/** Conversations kept in this browser, newest first. */
import type { ChatEntry } from '../hooks/useAgentChat'
import type { StorageLike } from './drawingStore'

export interface SavedChat {
  id: string
  title: string
  updatedAt: number
  entries: ChatEntry[]
}

const KEY = 'openview:chats'
const CURRENT_KEY = 'openview:chat'
export const MAX_CHATS = 30
const MAX_TITLE = 60

export function chatTitle(entries: readonly ChatEntry[]): string {
  const text = (entries.find((entry) => entry.role === 'user')?.text ?? 'New chat').replace(/\s+/g, ' ')
  return text.length > MAX_TITLE ? `${text.slice(0, MAX_TITLE - 1)}…` : text
}

function isChat(value: unknown): value is SavedChat {
  const chat = value as Partial<SavedChat> | null
  return (
    typeof chat?.id === 'string' &&
    typeof chat.title === 'string' &&
    typeof chat.updatedAt === 'number' &&
    Array.isArray(chat.entries) &&
    chat.entries.every(
      (entry) =>
        (entry?.role === 'user' || entry?.role === 'assistant') &&
        typeof entry.id === 'number' &&
        typeof entry.text === 'string' &&
        Array.isArray(entry.steps),
    )
  )
}

export interface ChatStore {
  /** The same array until something changes. */
  list(): SavedChat[]
  subscribe(listener: () => void): () => void
  save(id: string, entries: readonly ChatEntry[]): void
  remove(id: string): void
  /** The chat to show again after a reload. */
  current(): string | null
  setCurrent(id: string): void
}

/** For a browser that will not give us storage: chats last for the session. */
function memoryStorage(): StorageLike {
  const items = new Map<string, string>()
  return { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) }
}

export function createChatStore(storage: StorageLike | null, now: () => number = Date.now): ChatStore {
  const backing = storage ?? memoryStorage()
  const listeners = new Set<() => void>()
  let raw: string | null = null
  let chats: SavedChat[] = []

  function list(): SavedChat[] {
    try {
      const saved = backing.getItem(KEY)
      if (saved !== raw) {
        raw = saved
        const value: unknown = JSON.parse(saved ?? '[]')
        chats = Array.isArray(value) ? value.filter(isChat) : []
      }
    } catch {
      chats = []
    }
    return chats
  }

  /** Drops the oldest chats until the rest fit. */
  function write(next: SavedChat[]): void {
    // Never down to nothing: if even the newest cannot fit, what is saved stays.
    for (let count = next.length; count >= Math.min(1, next.length); count -= 1) {
      try {
        backing.setItem(KEY, JSON.stringify(next.slice(0, count)))
        break
      } catch {
        // Full storage.
      }
    }
    for (const listener of listeners) listener()
  }

  return {
    list,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    save(id, entries) {
      if (entries.length === 0) return
      const all = list()
      const before = all.find((chat) => chat.id === id)
      // Looking at an old chat must not move it to the top.
      if (before && JSON.stringify(before.entries) === JSON.stringify(entries)) return
      const chat = { id, title: chatTitle(entries), updatedAt: now(), entries: [...entries] }
      write([chat, ...all.filter((other) => other.id !== id)].slice(0, MAX_CHATS))
    },
    remove: (id) => write(list().filter((chat) => chat.id !== id)),
    current() {
      try {
        return backing.getItem(CURRENT_KEY)
      } catch {
        return null
      }
    },
    setCurrent(id) {
      try {
        backing.setItem(CURRENT_KEY, id)
      } catch {
        // The next reload starts a new chat.
      }
    },
  }
}
