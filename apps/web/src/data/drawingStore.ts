import { isDrawingKind, newDrawing } from '../chart/drawing/registry'
import type { Anchor, Drawing, DrawingKind } from '../chart/drawing/types'
import { createHistory, pushHistory, redoHistory, undoHistory, type History } from '../chart/history'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/**
 * One drawing list per symbol, shared by every pane and timeframe showing it,
 * with undo history. Being the only writer is what stops two charts of the same
 * market from overwriting each other.
 */
export interface DrawingStore {
  get(symbol: string): Drawing[]
  commit(symbol: string, next: Drawing[]): void
  /** Replaces the current state without adding an undo step. */
  amend(symbol: string, next: Drawing[]): void
  undo(symbol: string): void
  redo(symbol: string): void
  subscribe(listener: () => void): () => void
}

const STORAGE_KEY = 'openview:drawings:v2'
/** Written by earlier versions, keyed `SYMBOL|interval`. Read once, never changed. */
const LEGACY_KEY = 'openview:drawings'
const EMPTY: Drawing[] = []

export function createDrawingStore(storage: StorageLike | null): DrawingStore {
  const histories = new Map<string, History<Drawing[]>>()
  const listeners = new Set<() => void>()
  const saved = read(storage)

  const history = (symbol: string): History<Drawing[]> => {
    let entry = histories.get(symbol)
    if (!entry) {
      entry = createHistory(saved[symbol] ?? EMPTY)
      histories.set(symbol, entry)
    }
    return entry
  }

  function apply(symbol: string, next: History<Drawing[]>) {
    if (next === history(symbol)) return
    histories.set(symbol, next)
    saved[symbol] = next.present
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(saved))
    } catch {
      // Quota or a disabled store: the session stays usable.
    }
    for (const listener of listeners) listener()
  }

  return {
    get: (symbol) => history(symbol).present,
    commit: (symbol, next) => apply(symbol, pushHistory(history(symbol), next, 100)),
    amend: (symbol, next) => apply(symbol, { ...history(symbol), present: next }),
    undo: (symbol) => apply(symbol, undoHistory(history(symbol))),
    redo: (symbol) => apply(symbol, redoHistory(history(symbol))),
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

function read(storage: StorageLike | null): Record<string, Drawing[]> {
  const current = parse(storage, STORAGE_KEY)
  const result: Record<string, Drawing[]> = {}
  if (current) {
    for (const [symbol, list] of Object.entries(current)) {
      if (Array.isArray(list)) result[symbol] = list.filter(isDrawing)
    }
    return result
  }

  for (const [key, list] of Object.entries(parse(storage, LEGACY_KEY) ?? {})) {
    const symbol = key.split('|')[0]
    if (!symbol || !Array.isArray(list)) continue
    result[symbol] = [...(result[symbol] ?? []), ...list.flatMap(migrate)]
  }
  return result
}

function parse(storage: StorageLike | null, key: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(storage?.getItem(key) ?? 'null')
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/** Old anchors were candle indices; only the ones stamped with a time survive. */
function migrate(value: unknown): Drawing[] {
  const old = value as { id?: unknown; kind?: unknown; points?: unknown } | null
  if (!old || typeof old.id !== 'string' || !isDrawingKind(old.kind) || !Array.isArray(old.points)) return []
  const points = old.points.filter(isAnchor).map(({ time, price }) => ({ time, price }))
  return points.length === old.points.length && points.length > 0
    ? [newDrawing(old.kind as DrawingKind, points, old.id)]
    : []
}

function isAnchor(value: unknown): value is Anchor {
  const point = value as Partial<Anchor> | null
  return !!point && Number.isFinite(point.time) && Number.isFinite(point.price)
}

function isDrawing(value: unknown): value is Drawing {
  const drawing = value as Partial<Drawing> | null
  return (
    !!drawing &&
    typeof drawing.id === 'string' &&
    typeof drawing.color === 'string' &&
    typeof drawing.width === 'number' &&
    isDrawingKind(drawing.kind) &&
    Array.isArray(drawing.points) &&
    drawing.points.length > 0 &&
    drawing.points.every(isAnchor)
  )
}

function browserStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** The app-wide store. */
export const drawingStore = createDrawingStore(typeof window === 'undefined' ? null : browserStorage())
