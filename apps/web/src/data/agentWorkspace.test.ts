import { WORKSPACE_ACTIONS } from '@openview/shared'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_LAYOUT_SYNC } from '../chart/layouts'
import { newDrawing } from '../chart/drawing/registry'
import { runWorkspaceAction, withPaneIds, type AgentApp } from './agentWorkspace'
import { createDrawingStore } from './drawingStore'
import { scanStore } from './scanStore'
import { defaultIndicatorSettings } from './indicatorSettings'

function app(overrides: Partial<AgentApp> = {}): AgentApp {
  return {
    charts: [{ symbol: 'BTCUSDT', interval: '15m', replaying: false }],
    active: 0,
    sync: { ...DEFAULT_LAYOUT_SYNC, symbol: true },
    chartType: 'candles',
    indicators: defaultIndicatorSettings(),
    watchlist: ['BTCUSDT'],
    alerts: [],
    savedLayouts: [],
    panel: null,
    drawing: { hidden: false, locked: false, magnet: 'off', tool: 'cursor', keepDrawing: false },
    store: createDrawingStore(null),
    setCharts: vi.fn(),
    setChartType: vi.fn(),
    setIndicators: vi.fn(),
    setWatchlist: vi.fn(),
    setAlerts: vi.fn(),
    setSavedLayouts: vi.fn(),
    setPanel: vi.fn(),
    setPanelWidth: vi.fn(),
    setDrawing: vi.fn(),
    view: () => undefined,
    showRange: vi.fn(async () => {}),
    replay: vi.fn(),
    screenshot: () => true,
    ...overrides,
  }
}

const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']

describe('runWorkspaceAction', () => {
  it('knows every action in the wire contract', () => {
    for (const action of WORKSPACE_ACTIONS) {
      try {
        runWorkspaceAction(action, {}, app())
      } catch (error) {
        expect(error).not.toBeInstanceOf(TypeError)
      }
    }
  })

  it('opens four different markets and unlinks the symbol', () => {
    const target = app()
    runWorkspaceAction('set_layout', { charts: symbols.map((symbol) => ({ symbol })) }, target)
    expect(target.setCharts).toHaveBeenCalledWith(
      symbols.map((symbol) => ({ symbol, interval: '15m' })),
      0,
      expect.objectContaining({ symbol: false }),
    )
  })

  it('closes a numbered chart but never the last one', () => {
    const charts = symbols.slice(0, 2).map((symbol) => ({ symbol, interval: '1h' as const, replaying: false }))
    const target = app({ charts, active: 1 })
    runWorkspaceAction('close_chart', { chart: 1 }, target)
    expect(target.setCharts).toHaveBeenCalledWith([{ symbol: 'ETHUSDT', interval: '1h' }], 0)
    expect(() => runWorkspaceAction('close_chart', {}, app())).toThrow('only chart')
  })

  it('refuses a grid size and settings the app does not allow', () => {
    expect(() => runWorkspaceAction('set_layout', { count: 17 }, app())).toThrow('not 17')
    for (const add of [{ type: 'rsi', params: { period: 0 } }, { type: 'rsi', params: { fast: 3 } }, { type: 'nope' }, { type: 'rsi', params: 21 }, { type: 'rsi', params: [] }]) {
      expect(() => runWorkspaceAction('set_indicators', { add: [add] }, app())).toThrow()
    }
  })

  it('adds several copies of an indicator, changes one and removes them by type', () => {
    const target = app()
    target.setIndicators = vi.fn((next) => void (target.indicators = next))
    const add = [9, 21].map((period) => ({ type: 'ema', params: { period } }))
    runWorkspaceAction('set_indicators', { add }, target)
    const id = target.indicators[2]?.id
    runWorkspaceAction('set_indicators', { update: [{ id, params: { period: 200 } }] }, target)
    expect(target.indicators.map((i) => i.params.period)).toEqual([undefined, 9, 200])
    runWorkspaceAction('set_indicators', { remove: ['ema'] }, target)
    expect(target.indicators.map((i) => i.id)).toEqual(['volume-1'])
  })

  it('moves drawings but leaves locked ones alone', () => {
    const target = app()
    const line = (id: string, locked = false) => ({
      ...newDrawing('horizontal', [{ time: 1, price: 10 }], id),
      locked,
    })
    target.store.commit('BTCUSDT', [line('a'), line('b', true)])
    expect(runWorkspaceAction('update_drawings', { ids: ['a', 'b'], price_offset: 5 }, target)).toMatchObject({
      updated: 1,
    })
    expect(target.store.get('BTCUSDT').map((d) => d.points[0]?.price)).toEqual([15, 10])
  })

  it('keeps the identity of the charts that stay open', () => {
    const charts = symbols.slice(0, 2).map((symbol, i) => ({
      id: `pane-${i + 1}`,
      symbol,
      interval: '1h' as const,
      replaying: false,
    }))
    const target = app({ charts })
    runWorkspaceAction('close_chart', { chart: 1 }, target)
    expect(target.setCharts).toHaveBeenCalledWith([{ id: 'pane-2', symbol: 'ETHUSDT', interval: '1h' }], 0)
    const [, second] = charts
    if (!second) throw new Error('two charts expected')
    const next = withPaneIds([{ ...second }, { symbol: 'SOLUSDT', interval: '1h' as const }])
    expect(next.map((chart) => chart.id)).toEqual(['pane-2', 'pane-1'])
  })

  it('refuses values it cannot apply', () => {
    const target = app()
    target.store.commit('BTCUSDT', [newDrawing('horizontal', [{ time: 1, price: 1e308 }], 'a')])
    for (const change of [{ color: 'red' }, { width: -1 }, { price_offset: 1e308 }]) {
      expect(() => runWorkspaceAction('update_drawings', { ids: ['a'], ...change }, target)).toThrow()
    }
    expect(() => runWorkspaceAction('replay', { action: 'play' }, target)).toThrow('loading')
    const loaded = [{ symbol: 'BTCUSDT', interval: '1h' as const, replaying: false, candles: [{ time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }] }]
    const screenshot = vi.fn(() => false)
    expect(() => runWorkspaceAction('save_screenshot', {}, app({ charts: loaded, screenshot }))).toThrow('loading')
    expect(screenshot).toHaveBeenCalled()
  })

  it('finds a saved layout however its name is spaced', () => {
    const saved = { id: '1', name: 'Morning layout', panes: [], sync: DEFAULT_LAYOUT_SYNC }
    const target = app({ savedLayouts: [saved] })
    runWorkspaceAction('manage_layouts', { action: 'delete', name: 'Morning  layout' }, target)
    expect(target.setSavedLayouts).toHaveBeenCalledWith([])
  })

  it('opens any number of charts and closes one from a large grid', () => {
    for (let count = 1; count <= 16; count += 1) {
      expect(() => runWorkspaceAction('set_layout', { count }, app())).not.toThrow()
    }
    const charts = Array.from({ length: 12 }, () => ({ symbol: 'BTCUSDT', interval: '1h' as const, replaying: false }))
    expect(runWorkspaceAction('close_chart', {}, app({ charts }))).toMatchObject({ open: 11 })
  })

  it('reads indicator values and hands over a drawing tool', () => {
    const candles = Array.from({ length: 30 }, (_, i) => ({ time: i, open: i, high: i, low: i, close: i, volume: 1 }))
    const target = app({ charts: [{ symbol: 'BTCUSDT', interval: '1h', replaying: false, candles }] })
    target.indicators = [{ id: 'sma-1', type: 'sma', params: { period: 3 }, color: '#000000' }]
    expect(runWorkspaceAction('get_workspace', {}, target)).toMatchObject({
      charts: [{ readings: [{ id: 'sma-1', values: { value: 28 } }] }],
    })
    runWorkspaceAction('drawing_settings', { tool: 'trendline', keep_drawing: true }, target)
    expect(target.setDrawing).toHaveBeenCalledWith(expect.objectContaining({ tool: 'trendline', keepDrawing: true }))
    expect(() => runWorkspaceAction('drawing_settings', { tool: 'laser' }, target)).toThrow('tool must be')
    expect(runWorkspaceAction('search_symbols', { query: 'doge' }, target)).toMatchObject({
      symbols: [{ symbol: 'DOGEUSDT' }],
    })
  })

  it('will not capture or replay a chart without enough candles', () => {
    const candle = { time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }
    const chart = { symbol: 'BTCUSDT', interval: '1h' as const, replaying: false }
    const screenshot = vi.fn(() => true)
    const empty = app({ charts: [{ ...chart, candles: [] }], screenshot })
    expect(() => runWorkspaceAction('save_screenshot', {}, empty)).toThrow('loading')
    expect(screenshot).not.toHaveBeenCalled()
    const one = app({ charts: [{ ...chart, candles: [candle], lastCandle: candle }] })
    expect(() => runWorkspaceAction('replay', { action: 'start' }, one)).toThrow('loading')
  })

  it('keeps replay controls working while only the first candle is shown', () => {
    const candles = [{ time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }]
    const target = app({ charts: [{ symbol: 'BTCUSDT', interval: '1h', replaying: true, candles }] })
    runWorkspaceAction('replay', { action: 'forward' }, target)
    expect(target.replay).toHaveBeenCalledWith(0, 'forward', undefined)
  })
})

describe('drawing levels and templates', () => {
  it('rejects levels that are not numbers', () => {
    const target = app()
    expect(() => runWorkspaceAction('update_drawings', { ids: ['a'], levels: ['x'] }, target)).toThrow('levels')
    expect(() => runWorkspaceAction('drawing_templates', { action: 'list', tool: 'nope' }, target)).toThrow('tool id')
    expect(runWorkspaceAction('drawing_templates', { action: 'list', tool: 'fibonacci' }, target)).toMatchObject({ named: [] })
  })
})

describe('levels on the wrong tool', () => {
  it('are refused without changing anything', () => {
    const target = app()
    const symbol = target.charts[target.active]?.symbol ?? ''
    const line = { id: 'h', kind: 'horizontal' as const, points: [{ time: 1, price: 1 }], color: '#ffffff', width: 1, style: 'solid' as const }
    target.store.commit(symbol, [line])
    expect(() => runWorkspaceAction('update_drawings', { ids: ['h'], levels: [0.5] }, target)).toThrow('no levels')
    expect(target.store.get(symbol)).toEqual([line])
  })
})

describe('scan_watchlist', () => {
  it('changes nothing when an argument is refused', () => {
    scanStore.update({ daily: '09:00' })
    expect(() => runWorkspaceAction('scan_watchlist', { daily: null, interval: 'bad' }, app())).toThrow(/interval/)
    expect(scanStore.get().daily).toBe('09:00')
  })
})

describe('backtest', () => {
  it('switches the chart before the download, not over later changes', async () => {
    const target = app()
    const run = runWorkspaceAction(
      'backtest',
      { symbol: 'ETHUSDT', strategy: { entry: [{ left: 1, op: 'above', right: 0 }], stop_percent: 5 } },
      target,
    )
    expect(target.setCharts).toHaveBeenCalledWith([{ symbol: 'ETHUSDT', interval: '15m' }], 0)
    // There is no server to download from here.
    await expect(run).rejects.toThrow()
  })
})
