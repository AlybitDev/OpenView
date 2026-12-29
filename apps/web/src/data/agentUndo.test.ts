import { describe, expect, it } from 'vitest'
import { newDrawing } from '../chart/drawing/registry'
import {
  changeJournal,
  diffSnapshots,
  mergeChanges,
  recordingApp,
  revertChanges,
  takeSnapshot,
  type Change,
} from './agentUndo'
import type { AgentApp } from './agentWorkspace'
import type { PriceAlert } from './alerts'
import { createDrawingStore } from './drawingStore'

const alert = (id: string): PriceAlert => ({ id, symbol: 'BTCUSDT', condition: 'above', price: 1, createdAt: 0, status: 'active' })

function fakeApp() {
  const app = {
    charts: [{ id: 'pane-1', symbol: 'BTCUSDT', interval: '1h', replaying: false }] as AgentApp['charts'],
    active: 0,
    sync: {},
    chartType: 'candles',
    indicators: [],
    watchlist: ['BTCUSDT'],
    alerts: [alert('mine')],
    savedLayouts: [],
    store: createDrawingStore(null),
    setCharts: (charts: AgentApp['charts']) => void (app.charts = charts),
    setChartType: (type: string) => void (app.chartType = type),
    setIndicators: () => {},
    setWatchlist: (symbols: string[]) => void (app.watchlist = symbols),
    setAlerts: (alerts: PriceAlert[]) => void (app.alerts = alerts),
    setSavedLayouts: () => {},
  }
  return app as typeof app & AgentApp
}

const line = (id: string) => newDrawing('horizontal', [{ time: 1, price: 2 }], id)

describe('undoing a reply', () => {
  it('takes back what was added, changed and removed', () => {
    const app = fakeApp()
    app.store.commit('BTCUSDT', [line('old')])
    const before = takeSnapshot(app)

    app.store.commit('BTCUSDT', [line('new')])
    app.alerts = [alert('theirs'), alert('mine')]
    app.watchlist = ['BTCUSDT', 'ETHUSDT']
    app.chartType = 'line'
    const changes = diffSnapshots(before, takeSnapshot(app))

    expect(revertChanges(app, changes)).toEqual({ undone: 5, kept: 0 })
    expect(app.store.get('BTCUSDT').map((drawing) => drawing.id)).toEqual(['old'])
    expect(app.alerts.map((item) => item.id)).toEqual(['mine'])
    expect(app.watchlist).toEqual(['BTCUSDT'])
    expect(app.chartType).toBe('candles')
  })

  it('leaves alone what was changed again since', () => {
    const app = fakeApp()
    const before = takeSnapshot(app)
    app.watchlist = ['ETHUSDT']
    app.chartType = 'line'
    const changes = diffSnapshots(before, takeSnapshot(app))
    app.watchlist = ['SOLUSDT']

    expect(revertChanges(app, changes)).toEqual({ undone: 1, kept: 1 })
    expect(app.watchlist).toEqual(['SOLUSDT'])
  })

  it('joins several commands and drops what ended where it began', () => {
    const merged = mergeChanges(
      [{ key: 'chartType', before: 'candles', after: 'line' }],
      [
        { key: 'chartType', before: 'line', after: 'candles' },
        { key: 'watchlist', before: [], after: ['ETHUSDT'] },
      ],
    )
    expect(merged.map((change) => change.key)).toEqual(['watchlist'])
  })

  it('does not mind the order of fields', () => {
    const app = fakeApp()
    app.alerts = []
    const changes = [{ key: 'watchlist', before: [], after: app.watchlist }, { key: 'alert:a', after: alert('a') }]
    app.alerts = [Object.fromEntries(Object.entries(alert('a')).reverse()) as unknown as PriceAlert]
    expect(revertChanges(app, changes)).toEqual({ undone: 2, kept: 0 })
  })

  it('notes only what the assistant sets, not what the user does meanwhile', () => {
    const app = fakeApp()
    let changes: Change[] = []
    const recording = recordingApp(app, (next) => (changes = mergeChanges(changes, next)))
    recording.setChartType('line')
    // The user's own edit, while the command is still settling.
    app.watchlist = ['BTCUSDT', 'SOLUSDT']
    expect(changes.map((change) => change.key)).toEqual(['chartType'])
    revertChanges(app, changes)
    expect(app.watchlist).toEqual(['BTCUSDT', 'SOLUSDT'])
    expect(app.chartType).toBe('candles')
  })

  it('puts removed drawings back where they were', () => {
    const app = fakeApp()
    app.store.commit('BTCUSDT', ['a', 'b', 'c', 'd'].map(line))
    let changes: Change[] = []
    recordingApp(app, (next) => (changes = mergeChanges(changes, next))).store.commit('BTCUSDT', [line('b'), line('d')])
    revertChanges(app, changes)
    expect(app.store.get('BTCUSDT').map((drawing) => drawing.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('never notes a late command in the next reply', () => {
    changeJournal.begin()
    const first = changeJournal.current()
    first?.note([{ key: 'chartType', before: 'candles', after: 'line' }])
    expect(changeJournal.end()).toHaveLength(1)
    changeJournal.begin()
    first?.note([{ key: 'watchlist', before: [], after: ['ETHUSDT'] }])
    expect(changeJournal.end()).toEqual([])
  })
})
