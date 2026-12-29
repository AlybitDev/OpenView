/**
 * What the assistant changed while answering, so one reply can be taken back.
 * Its own writes are noted as it makes them, so what the user does meanwhile is
 * never taken for the assistant's. Undoing leaves alone whatever has changed
 * again since, rather than rolling the whole screen back.
 */
import type { Drawing } from '../chart/drawing/types'
import { PRESET_INTERVAL } from '../chart/ranges'
import { withPaneIds, type AgentApp } from './agentWorkspace'
import type { DrawingStore } from './drawingStore'

export interface Change {
  key: string
  /** Absent when the thing did not exist. */
  before?: unknown
  after?: unknown
  /** Where a removed drawing sat, which decides what it is drawn over. */
  at?: number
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

const layoutOf = (charts: readonly { id?: string; symbol: string; interval: string }[], sync: AgentApp['sync']) => ({
  charts: charts.map(({ id, symbol, interval }) => ({ id, symbol, interval })),
  sync,
})

const byId = (kind: string, items: readonly { id: string }[]): Snapshot =>
  new Map(items.map((item) => [`${kind}:${item.id}`, item]))

export function takeSnapshot(app: AgentApp): Snapshot {
  const snapshot: Snapshot = new Map()
  snapshot.set('charts', layoutOf(app.charts, app.sync))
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
    .map((key) => {
      const change: Change = { key, before: before.get(key), after: after.get(key) }
      if (!key.startsWith('drawing:') || change.after !== undefined) return change
      const market = key.slice(0, key.indexOf(':', 'drawing:'.length) + 1)
      return { ...change, at: [...before.keys()].filter((other) => other.startsWith(market)).indexOf(key) }
    })
}

/** Joins the changes of several commands: first `before`, last `after`. */
export function mergeChanges(earlier: readonly Change[], later: readonly Change[]): Change[] {
  const merged = new Map(earlier.map((change) => [change.key, change]))
  for (const change of later) {
    const first = merged.get(change.key)
    const at = first?.at ?? change.at
    merged.set(change.key, first ? { ...change, before: first.before, ...(at === undefined ? {} : { at }) } : change)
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

  // Removed drawings go back from the lowest up, so each lands where it was.
  for (const { key, before, at } of [...due].sort((a, b) => (a.at ?? 0) - (b.at ?? 0))) {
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
      const [symbol = '', ...parts] = rest
      const id = parts.join(':')
      const list = drawings.get(symbol) ?? app.store.get(symbol)
      const previous = before as Drawing | undefined
      let next: Drawing[]
      if (!previous) next = list.filter((drawing) => drawing.id !== id)
      else if (list.some((drawing) => drawing.id === id)) next = list.map((d) => (d.id === id ? previous : d))
      else next = list.toSpliced(at ?? list.length, 0, previous)
      drawings.set(symbol, next)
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

type Note = (changes: Change[]) => void

const drawingsOf = (store: Pick<DrawingStore, 'get'>, symbol: string): Snapshot =>
  new Map(store.get(symbol).map((drawing) => [`drawing:${symbol}:${drawing.id}`, drawing]))

/** The store as the assistant sees it: what it writes is noted. */
export function recordingStore<
  T extends Pick<DrawingStore, 'get' | 'commit'> & Partial<Pick<DrawingStore, 'undo' | 'redo'>>,
>(store: T, note: Note): T {
  const noting = (symbol: string, write: () => void) => {
    const before = drawingsOf(store, symbol)
    write()
    note(diffSnapshots(before, drawingsOf(store, symbol)))
  }
  return {
    ...store,
    commit: (symbol: string, next: Drawing[]) => noting(symbol, () => store.commit(symbol, next)),
    undo: (symbol: string) => noting(symbol, () => store.undo?.(symbol)),
    redo: (symbol: string) => noting(symbol, () => store.redo?.(symbol)),
  }
}

/** The app as the assistant sees it: what it sets is noted. */
export function recordingApp(app: AgentApp, note: Note): AgentApp {
  // What the app holds now, as far as this command knows: it may set twice.
  let { charts, sync, chartType, indicators, watchlist, alerts, savedLayouts } = app
  const one = (key: string, before: unknown, after: unknown) =>
    note(diffSnapshots(new Map([[key, before]]), new Map([[key, after]])))
  const layout = (next: AgentApp['charts'], links: AgentApp['sync']) => {
    one('charts', layoutOf(charts, sync), layoutOf(next, links))
    charts = next
    sync = links
  }

  return {
    ...app,
    store: recordingStore(app.store, note),
    setCharts(next, active, links) {
      app.setCharts(next, active, links)
      layout(withPaneIds(next).map((chart) => ({ ...chart, replaying: false })), links ?? sync)
    },
    showRange(range) {
      const shown = app.showRange(range)
      const interval = PRESET_INTERVAL[range]
      // A replaying chart keeps its interval.
      if (!charts[app.active]?.replaying) {
        layout(charts.map((chart, i) => (i === app.active || sync.interval ? { ...chart, interval } : chart)), sync)
      }
      return shown
    },
    setChartType(next) {
      app.setChartType(next)
      one('chartType', chartType, next)
      chartType = next
    },
    setIndicators(next) {
      app.setIndicators(next)
      one('indicators', indicators, next)
      indicators = next
    },
    setWatchlist(next) {
      app.setWatchlist(next)
      one('watchlist', watchlist, next)
      watchlist = next
    },
    setAlerts(next) {
      app.setAlerts(next)
      note(diffSnapshots(byId('alert', alerts), byId('alert', next)))
      alerts = next
    },
    setSavedLayouts(next) {
      app.setSavedLayouts(next)
      note(diffSnapshots(byId('layout', savedLayouts), byId('layout', next)))
      savedLayouts = next
    },
  }
}

export interface Journal {
  /** Ignored once the reply has ended, so it can never land in the next one. */
  note: Note
}

let open: (Journal & { changes: Change[] }) | null = null

/** Collects the changes of one chat reply, between `begin` and `end`. */
export const changeJournal = {
  begin(): void {
    const journal = {
      changes: [] as Change[],
      note(changes: Change[]) {
        if (open === journal) journal.changes = mergeChanges(journal.changes, changes)
      },
    }
    open = journal
  },
  /** The reply in progress; a command keeps hold of it until it is done. */
  current: (): Journal | null => open,
  end(): Change[] {
    const changes = open?.changes ?? []
    open = null
    return changes
  },
}
