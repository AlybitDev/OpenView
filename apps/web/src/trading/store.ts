/**
 * The paper account, kept in this browser. Every change reads the saved state
 * first, so tabs build on each other's work. Nothing locks the storage: two
 * tabs writing at the very same moment keep only the later account.
 */
import { MAX_LEVERAGE, newAccount, type PaperState } from './engine.ts'

const STORAGE_KEY = 'openview:paper'

export interface PaperStore {
  get(): PaperState
  /** Applies a change to the latest state; returning it unchanged writes nothing. */
  update(change: (state: PaperState) => PaperState): PaperState
  /** False while the latest account exists only in this tab's memory. */
  isSaved(): boolean
  subscribe(listener: () => void): () => void
}

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

type Row = Record<string, unknown>

const above = (value: unknown) => isNumber(value) && value > 0
const optional = (value: unknown) => value === undefined || above(value)
const oneOf = (value: unknown, options: readonly string[]) => options.includes(value as string)

const isOrder = (row: Row) =>
  typeof row.id === 'string' &&
  oneOf(row.side, ['buy', 'sell']) &&
  above(row.qty) &&
  optional(row.price) &&
  optional(row.takeProfit) &&
  optional(row.stopLoss)

const isWorking = (row: Row) =>
  isOrder(row) && oneOf(row.type, ['limit', 'stop']) && above(row.price) && isNumber(row.createdAt)

const isDone = (row: Row) =>
  isOrder(row) &&
  oneOf(row.type, ['market', 'limit', 'stop']) &&
  oneOf(row.status, ['filled', 'cancelled', 'rejected']) &&
  isNumber(row.doneAt)

const isPosition = (row: Row) =>
  isNumber(row.qty) &&
  row.qty !== 0 &&
  above(row.avgPrice) &&
  isNumber(row.openedAt) &&
  optional(row.takeProfit) &&
  optional(row.stopLoss)

const isFill = (row: Row) =>
  oneOf(row.side, ['buy', 'sell']) &&
  above(row.qty) &&
  above(row.price) &&
  [row.time, row.pnl, row.commission, row.balance].every(isNumber)

const rows = <T>(value: unknown, valid: (row: Row) => boolean): T[] =>
  Array.isArray(value)
    ? (value.filter(
        (row: unknown) => typeof row === 'object' && row !== null && typeof (row as Row).symbol === 'string' && valid(row as Row),
      ) as T[])
    : []

/** A market has one net position; anything more is damaged data. */
const onePerMarket = <T extends { symbol: string }>(list: T[]): T[] =>
  list.filter((row, i) => list.findIndex((other) => other.symbol === row.symbol) === i)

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
      orders: rows(saved.orders, isWorking),
      positions: onePerMarket(rows(saved.positions, isPosition)),
      done: rows(saved.done, isDone),
      fills: rows(saved.fills, isFill),
    }
  } catch {
    return newAccount()
  }
}

export function createPaperStore(storage: () => StorageLike | null): PaperStore {
  let raw: string | null = null
  let state: PaperState | null = null
  const listeners = new Set<() => void>()
  let unsaved = false

  function get(): PaperState {
    let saved = raw
    try {
      const available = storage()
      // A missing key is a real answer: the account was removed.
      if (available) saved = available.getItem(STORAGE_KEY)
    } catch {
      // Blocked storage: the account lasts for this session.
    }
    // The same object until the saved text changes, as React requires.
    if (state === null || saved !== raw) {
      raw = saved
      state = parseAccount(saved)
      unsaved = false
    }
    return state
  }

  const emit = () => {
    for (const listener of listeners) listener()
  }

  function write(next: PaperState): void {
    const text = JSON.stringify(next)
    try {
      const available = storage()
      if (!available) throw new Error('no storage')
      available.setItem(STORAGE_KEY, text)
      raw = text
      unsaved = false
    } catch {
      // Keep `raw`, so the unsaved state is not replaced by the older one.
      unsaved = true
    }
  }

  return {
    get,
    isSaved: () => !unsaved,
    update(change) {
      const before = get()
      const next = change(before)
      if (next === before && !unsaved) return before
      state = next
      write(next)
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
