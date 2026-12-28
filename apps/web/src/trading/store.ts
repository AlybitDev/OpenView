/**
 * The paper account, kept in this browser. Every change reads the saved state
 * first, so a second tab cannot fill an order this one has already filled.
 */
import { MAX_LEVERAGE, newAccount, type PaperState } from './engine.ts'

const STORAGE_KEY = 'openview:paper'

export interface PaperStore {
  get(): PaperState
  /** Applies a change to the latest state; returning it unchanged writes nothing. */
  update(change: (state: PaperState) => PaperState): PaperState
  subscribe(listener: () => void): () => void
}

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

const rows = <T>(value: unknown, numbers: readonly string[]): T[] =>
  Array.isArray(value)
    ? (value.filter(
        (row: unknown) =>
          typeof row === 'object' &&
          row !== null &&
          typeof (row as { symbol?: unknown }).symbol === 'string' &&
          numbers.every((key) => isNumber((row as Record<string, unknown>)[key])),
      ) as T[])
    : []

/** Bad rows are dropped one by one; an unreadable account starts over. */
export function parseAccount(raw: string | null): PaperState {
  try {
    const saved = JSON.parse(raw ?? 'null') as Partial<PaperState> | null
    if (!saved || !isNumber(saved.balance) || !isNumber(saved.startingBalance)) return newAccount()
    const { leverage, commission } = saved
    return {
      startingBalance: saved.startingBalance,
      balance: saved.balance,
      leverage: isNumber(leverage) && leverage >= 1 && leverage <= MAX_LEVERAGE ? leverage : 1,
      commission: isNumber(commission) && commission >= 0 && commission <= 5 ? commission : 0,
      orders: rows(saved.orders, ['qty', 'price', 'createdAt']),
      positions: rows(saved.positions, ['qty', 'avgPrice', 'openedAt']),
      done: rows(saved.done, ['qty', 'doneAt']),
      fills: rows(saved.fills, ['qty', 'price', 'time', 'pnl', 'balance']),
    }
  } catch {
    return newAccount()
  }
}

export function createPaperStore(storage: () => StorageLike | null): PaperStore {
  let raw: string | null = null
  let state: PaperState | null = null
  const listeners = new Set<() => void>()

  function get(): PaperState {
    let saved = raw
    try {
      saved = storage()?.getItem(STORAGE_KEY) ?? raw
    } catch {
      // Blocked storage: the account lasts for this session.
    }
    // The same object until the saved text changes, as React requires.
    if (state === null || saved !== raw) {
      raw = saved
      state = parseAccount(saved)
    }
    return state
  }

  const emit = () => {
    for (const listener of listeners) listener()
  }

  return {
    get,
    update(change) {
      const before = get()
      const next = change(before)
      if (next === before) return before
      state = next
      const text = JSON.stringify(next)
      try {
        storage()?.setItem(STORAGE_KEY, text)
        raw = text
      } catch {
        // Keep `raw`, so the unsaved state is not replaced by the older one.
      }
      emit()
      return next
    },
    subscribe(listener) {
      listeners.add(listener)
      // Changes made by another tab.
      if (typeof window !== 'undefined') window.addEventListener('storage', listener)
      return () => {
        listeners.delete(listener)
        if (typeof window !== 'undefined') window.removeEventListener('storage', listener)
      }
    },
  }
}

export const paperStore = createPaperStore(() => (typeof localStorage === 'undefined' ? null : localStorage))
