/** The journal, kept in this browser; every change builds on the saved copy. */
import { MAX_REASON, type Trade } from './journal.ts'

const KEY = 'openview:journal'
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

const trim = (trades: readonly Trade[], images: number): Trade[] =>
  trades.slice(0, MAX_TRADES).map((trade, i) => {
    if (i < images || trade.image === undefined) return trade
    const { image: _dropped, ...rest } = trade
    return rest
  })

export function createJournalStore(storage: () => StorageLike | null) {
  let raw: string | null = null
  let trades: Trade[] | null = null
  const listeners = new Set<() => void>()

  function get(): Trade[] {
    let saved = raw
    try {
      saved = storage()?.getItem(KEY) ?? raw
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
    const next = change(before)
    if (next === before) return
    trades = trim(next, MAX_IMAGES)
    // Full storage gives up pictures first, then the oldest trades.
    for (const attempt of [trades, trim(trades, 5), trim(trades, 0).slice(0, 50)]) {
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
    remove: (id: string) => update((list) => list.filter((trade) => trade.id !== id)),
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

/** Reasons given with an order, waiting for its trade to appear. */
const pending = new Map<string, string>()

export function noteReason(key: string, reason: string): void {
  if (reason.trim()) pending.set(key, reason.trim())
}

export function takeReason(key: string): string | undefined {
  const reason = pending.get(key)
  pending.delete(key)
  return reason
}
