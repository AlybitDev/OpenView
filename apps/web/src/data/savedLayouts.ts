import { randomId } from '../lib/id'
import { INTERVALS, type Interval } from '@openview/shared'
import { LAYOUT_COUNTS, type LayoutSync } from '../chart/layouts'
import { normaliseSymbol } from './watchlistStore'

const STORAGE_KEY = 'openview:saved-layouts'

/** Longest name we keep, so a paste cannot blow up the menu. */
export const MAX_LAYOUT_NAME = 32

/** Above this the menu stops being a shortcut and starts being a list. */
export const MAX_SAVED_LAYOUTS = 20

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface SavedPane {
  symbol: string
  interval: Interval
}

/** A named grid: what every pane shows plus which settings are linked. */
export interface SavedLayout {
  id: string
  name: string
  panes: SavedPane[]
  sync: LayoutSync
}

export interface SavedLayoutStore {
  load(): SavedLayout[]
  save(layouts: readonly SavedLayout[]): void
}

const COUNT_VALUES: readonly number[] = LAYOUT_COUNTS
const INTERVAL_VALUES: readonly string[] = INTERVALS

/** Trims and collapses whitespace, then caps the length. */
export function normaliseLayoutName(raw: string): string {
  // Trimmed again after the cut, so normalising twice gives the same name.
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_LAYOUT_NAME).trim()
}

function isInterval(value: unknown): value is Interval {
  return typeof value === 'string' && INTERVAL_VALUES.includes(value)
}

function parseSync(value: unknown): LayoutSync {
  const body = (typeof value === 'object' && value !== null ? value : {}) as Partial<LayoutSync>
  return {
    symbol: body.symbol === true,
    interval: body.interval === true,
    crosshair: body.crosshair === true,
    time: body.time === true,
    dateRange: body.dateRange === true,
  }
}

function parsePanes(value: unknown): SavedPane[] | null {
  if (!Array.isArray(value) || !COUNT_VALUES.includes(value.length)) return null

  const panes: SavedPane[] = []
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) return null
    const pane = entry as Partial<SavedPane>
    const symbol = typeof pane.symbol === 'string' ? normaliseSymbol(pane.symbol) : null
    if (!symbol || !isInterval(pane.interval)) return null
    panes.push({ symbol, interval: pane.interval })
  }
  return panes
}

function parseLayout(value: unknown): SavedLayout | null {
  if (typeof value !== 'object' || value === null) return null
  const body = value as Partial<SavedLayout>
  if (typeof body.id !== 'string' || body.id.trim() === '') return null

  const name = typeof body.name === 'string' ? normaliseLayoutName(body.name) : ''
  if (!name) return null

  const panes = parsePanes(body.panes)
  if (!panes) return null

  return { id: body.id, name, panes, sync: parseSync(body.sync) }
}

/** Stored layouts, silently dropping records we cannot restore faithfully. */
export function loadSavedLayouts(storage: StorageLike): SavedLayout[] {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    const layouts: SavedLayout[] = []
    const seen = new Set<string>()
    for (const entry of parsed.slice(0, MAX_SAVED_LAYOUTS)) {
      const layout = parseLayout(entry)
      if (!layout || seen.has(layout.id)) continue
      seen.add(layout.id)
      layouts.push(layout)
    }
    return layouts
  } catch {
    return []
  }
}

export function saveSavedLayouts(storage: StorageLike, layouts: readonly SavedLayout[]): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(layouts.slice(0, MAX_SAVED_LAYOUTS)))
  } catch {
    // Quota or private mode: the menu still works for this session.
  }
}

export interface SaveLayoutInput {
  name: string
  panes: readonly SavedPane[]
  sync: LayoutSync
}

/**
 * Adds a layout, or replaces the one with the same name (case-insensitive) so
 * saving the same workspace twice updates it instead of piling up duplicates.
 * The newest layout is first, and the list is capped.
 */
export function saveNamedLayout(
  layouts: readonly SavedLayout[],
  input: SaveLayoutInput,
  createId: () => string = defaultId,
): SavedLayout[] {
  const name = normaliseLayoutName(input.name)
  if (!name) return [...layouts]

  const key = name.toLowerCase()
  const existing = layouts.find((layout) => layout.name.toLowerCase() === key)
  const saved: SavedLayout = {
    id: existing?.id ?? createId(),
    name,
    panes: input.panes.map((pane) => ({ symbol: pane.symbol, interval: pane.interval })),
    sync: { ...input.sync },
  }

  return [saved, ...layouts.filter((layout) => layout.id !== saved.id)].slice(0, MAX_SAVED_LAYOUTS)
}

export function removeSavedLayout(layouts: readonly SavedLayout[], id: string): SavedLayout[] {
  return layouts.filter((layout) => layout.id !== id)
}

function defaultId(): string {
  return randomId()
}

export function createSavedLayoutStore(storage: StorageLike): SavedLayoutStore {
  return {
    load: () => loadSavedLayouts(storage),
    save: (layouts) => saveSavedLayouts(storage, layouts),
  }
}

export function browserSavedLayoutStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
