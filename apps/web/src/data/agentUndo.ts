/**
 * What the assistant changed while answering, so one reply can be taken back.
 * Each thing is noted on its own: undoing leaves alone whatever has changed
 * again since, rather than rolling the whole screen back.
 */
import type { Drawing } from '../chart/drawing/types'
import type { AgentApp } from './agentWorkspace'

export interface Change {
  key: string
  /** Absent when the thing did not exist. */
  before?: unknown
  after?: unknown
}

export type Snapshot = Map<string, unknown>

/** Field order differs once a value has been saved and read back. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'object' && item !== null && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  )

const same = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b)

export function takeSnapshot(app: AgentApp): Snapshot {
  const snapshot: Snapshot = new Map()
  snapshot.set('charts', {
    charts: app.charts.map(({ id, symbol, interval }) => ({ id, symbol, interval })),
    sync: app.sync,
  })
  snapshot.set('chartType', app.chartType)
  snapshot.set('indicators', app.indicators)
  snapshot.set('watchlist', app.watchlist)
  for (const alert of app.alerts) snapshot.set(`alert:${alert.id}`, alert)
  for (const layout of app.savedLayouts) snapshot.set(`layout:${layout.id}`, layout)
  for (const symbol of app.store.symbols()) {
    for (const drawing of app.store.get(symbol)) snapshot.set(`drawing:${symbol}:${drawing.id}`, drawing)
  }
  return snapshot
}

export function diffSnapshots(before: Snapshot, after: Snapshot): Change[] {
  const keys = new Set([...before.keys(), ...after.keys()])
  return [...keys]
    .filter((key) => !same(before.get(key), after.get(key)))
    .map((key) => ({ key, before: before.get(key), after: after.get(key) }))
}

/** Joins the changes of several commands: first `before`, last `after`. */
export function mergeChanges(earlier: readonly Change[], later: readonly Change[]): Change[] {
  const merged = new Map(earlier.map((change) => [change.key, change]))
  for (const change of later) {
    const first = merged.get(change.key)
    merged.set(change.key, first ? { ...change, before: first.before } : change)
  }
  return [...merged.values()].filter((change) => !same(change.before, change.after))
}

/** `items` with the one of this id replaced, added in front or removed. */
function withItem<T extends { id: string }>(items: readonly T[], id: string, next: T | undefined): T[] {
  if (!next) return items.filter((item) => item.id !== id)
  return items.some((item) => item.id === id) ? items.map((item) => (item.id === id ? next : item)) : [next, ...items]
}

export interface Reverted {
  undone: number
  /** Things left alone because they were changed again since. */
  kept: number
}

export function revertChanges(app: AgentApp, changes: readonly Change[]): Reverted {
  const now = takeSnapshot(app)
  const due = changes.filter((change) => same(now.get(change.key), change.after))
  let alerts = app.alerts
  let layouts = app.savedLayouts
  const drawings = new Map<string, Drawing[]>()

  for (const { key, before } of due) {
    const [kind, ...rest] = key.split(':')
    if (kind === 'charts') {
      const value = before as { charts: AgentApp['charts']; sync: AgentApp['sync'] }
      app.setCharts(value.charts, Math.min(app.active, value.charts.length - 1), value.sync)
    } else if (kind === 'chartType') {
      app.setChartType(before as AgentApp['chartType'])
    } else if (kind === 'indicators') {
      app.setIndicators(before as AgentApp['indicators'])
    } else if (kind === 'watchlist') {
      app.setWatchlist(before as string[])
    } else if (kind === 'alert') {
      alerts = withItem(alerts, rest.join(':'), before as AgentApp['alerts'][number] | undefined)
    } else if (kind === 'layout') {
      layouts = withItem(layouts, rest.join(':'), before as AgentApp['savedLayouts'][number] | undefined)
    } else if (kind === 'drawing') {
      const [symbol = '', ...id] = rest
      const list = drawings.get(symbol) ?? app.store.get(symbol)
      const next = before as Drawing | undefined
      const found = list.some((drawing) => drawing.id === id.join(':'))
      drawings.set(
        symbol,
        !next
          ? list.filter((drawing) => drawing.id !== id.join(':'))
          : found
            ? list.map((drawing) => (drawing.id === next.id ? next : drawing))
            : [...list, next],
      )
    }
  }
  if (alerts !== app.alerts) app.setAlerts(alerts)
  if (layouts !== app.savedLayouts) app.setSavedLayouts(layouts)
  // One commit a market, so the chart's own undo brings it all back.
  for (const [symbol, list] of drawings) app.store.commit(symbol, list)
  // Already back to how it was, say after a reload, is not something left over.
  const kept = changes.filter(({ key, before, after }) => !same(now.get(key), after) && !same(now.get(key), before))
  return { undone: changes.length - kept.length, kept: kept.length }
}

let journal: Change[] | null = null

/** Collects the changes made between `begin` and `end`: one chat reply. */
export const changeJournal = {
  begin(): void {
    journal = []
  },
  recording: (): boolean => journal !== null,
  note(changes: readonly Change[]): void {
    if (journal) journal = mergeChanges(journal, changes)
  },
  end(): Change[] {
    const changes = journal ?? []
    journal = null
    return changes
  },
}
