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
  list(): SavedChat[]
  save(id: string, entries: readonly ChatEntry[]): void
  remove(id: string): void
  /** The chat to show again after a reload. */
  current(): string | null
  setCurrent(id: string): void
}

export function createChatStore(storage: StorageLike | null, now: () => number = Date.now): ChatStore {
  function list(): SavedChat[] {
    try {
      const value: unknown = JSON.parse(storage?.getItem(KEY) ?? '[]')
      return Array.isArray(value) ? value.filter(isChat) : []
    } catch {
      return []
    }
  }

  /** Drops the oldest chats until the rest fit. */
  function write(chats: SavedChat[]): void {
    for (let count = chats.length; count >= 0; count -= 1) {
      try {
        storage?.setItem(KEY, JSON.stringify(chats.slice(0, count)))
        return
      } catch {
        // Full or unavailable storage.
      }
    }
  }

  return {
    list,
    save(id, entries) {
      if (entries.length === 0) return
      const chats = list()
      const before = chats.find((chat) => chat.id === id)
      // Looking at an old chat must not move it to the top.
      if (before && JSON.stringify(before.entries) === JSON.stringify(entries)) return
      const chat = { id, title: chatTitle(entries), updatedAt: now(), entries: [...entries] }
      write([chat, ...chats.filter((other) => other.id !== id)].slice(0, MAX_CHATS))
    },
    remove: (id) => write(list().filter((chat) => chat.id !== id)),
    current() {
      try {
        return storage?.getItem(CURRENT_KEY) ?? null
      } catch {
        return null
      }
    },
    setCurrent(id) {
      try {
        storage?.setItem(CURRENT_KEY, id)
      } catch {
        // The next reload starts a new chat.
      }
    },
  }
}
