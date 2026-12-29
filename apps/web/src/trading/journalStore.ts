/** The journal, kept in this browser; every change builds on the saved copy. */
import { MAX_REASON, type Trade } from './journal.ts'

const KEY = 'openview:journal'
/** Deleted trades, so the account's history does not bring them back. */
const REMOVED_KEY = 'openview:journal-removed'
const MAX_REMOVED = 500
export const MAX_TRADES = 300
/** Pictures are large; only the newest trades keep theirs. */
export const MAX_IMAGES = 40

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const isTrade = (value: unknown): value is Trade => {
  const trade = value as Partial<Trade> | null
  return (
    typeof trade?.id === 'string' &&
    typeof trade.symbol === 'string' &&
    (trade.side === 'long' || trade.side === 'short') &&
    [trade.openedAt, trade.entry, trade.qty, trade.pnl].every(Number.isFinite) &&
    Array.isArray(trade.stops) &&
    Array.isArray(trade.targets)
  )
}

const savedAt = (trade: Trade) => trade.savedAt ?? trade.openedAt

/** Keeps the trades saved most recently, in the order given; `images` of them keep their picture. */
function trim(trades: readonly Trade[], images: number, limit = MAX_TRADES): Trade[] {
  const newest = [...trades].sort((a, b) => savedAt(b) - savedAt(a)).slice(0, limit)
  const rank = new Map(newest.map((trade, i) => [trade, i]))
  return trades.flatMap((trade) => {
    const i = rank.get(trade)
    if (i === undefined) return []
    if (i < images || trade.image === undefined) return [trade]
    const { image: _dropped, ...rest } = trade
    return [rest]
  })
}

export function createJournalStore(storage: () => StorageLike | null) {
  let raw: string | null = null
  let trades: Trade[] | null = null
  const listeners = new Set<() => void>()
  let removedHere: string[] = []

  function removed(): string[] {
    try {
      const value: unknown = JSON.parse(storage()?.getItem(REMOVED_KEY) ?? '[]')
      if (Array.isArray(value)) return [...new Set([...removedHere, ...(value as string[])])]
    } catch {
      // Blocked or damaged storage: remember this session's.
    }
    return removedHere
  }

  function get(): Trade[] {
    let saved = raw
    try {
      const available = storage()
      // A missing key is a real answer: the journal was cleared.
      if (available) saved = available.getItem(KEY)
    } catch {
      // Blocked storage: the journal lasts for this session.
    }
    if (trades === null || saved !== raw) {
      raw = saved
      try {
        const value: unknown = JSON.parse(saved ?? '[]')
        trades = Array.isArray(value) ? value.filter(isTrade) : []
      } catch {
        trades = []
      }
    }
    return trades
  }

  function update(change: (trades: Trade[]) => Trade[]): void {
    const before = get()
    const changed = change(before)
    if (changed === before) return
    const gone = new Set(removed())
    const next = changed.filter((trade) => !gone.has(trade.id))
    if (next.length === before.length && next.every((trade, i) => trade === before[i])) return
    const known = new Set(before.map((trade) => trade.id))
    // Later than anything saved, even within the same millisecond.
    const stamp = before.reduce((latest, trade) => Math.max(latest, savedAt(trade) + 1), Date.now())
    trades = trim(
      next.map((trade) => (known.has(trade.id) ? trade : { ...trade, savedAt: stamp })),
      MAX_IMAGES,
    )
    // Full storage gives up pictures first, then the oldest trades.
    for (const attempt of [trades, trim(trades, 5), trim(trades, 0), trim(trades, 0, 50)]) {
      try {
        const text = JSON.stringify(attempt)
        storage()?.setItem(KEY, text)
        raw = text
        trades = attempt
        break
      } catch {
        // Try something smaller.
      }
    }
    for (const listener of listeners) listener()
  }

  return {
    get,
    update,
    note: (id: string, reason: string) =>
      update((list) => list.map((trade) => (trade.id === id ? { ...trade, reason: reason.slice(0, MAX_REASON) } : trade))),
    remove(id: string): void {
      removedHere = [...removed(), id].slice(-MAX_REMOVED)
      try {
        storage()?.setItem(REMOVED_KEY, JSON.stringify(removedHere))
      } catch {
        // Remembered until the tab closes.
      }
      // Already filtered by `update`; a new array makes it save.
      update((list) => [...list])
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      if (typeof window !== 'undefined') window.addEventListener('storage', listener)
      return () => {
        listeners.delete(listener)
        if (typeof window !== 'undefined') window.removeEventListener('storage', listener)
      }
    },
  }
}

export const journalStore = createJournalStore(() => (typeof localStorage === 'undefined' ? null : localStorage))
