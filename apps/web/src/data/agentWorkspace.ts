import { randomId } from '../lib/id'
import { isInterval, type Candle, type Interval, type WorkspaceAction } from '@openview/shared'
import { isChartType, type ChartType } from '../chart/chartTypes'
import type { MagnetMode, Tool } from '../chart/controller'
import {
  definition,
  INDICATOR_TYPES,
  indicatorLabel,
  searchIndicators,
  type IndicatorType,
} from '../chart/indicatorCatalog'
import { valueAt } from '../chart/indicators'
import { LAYOUT_COUNTS, type LayoutSync } from '../chart/layouts'
import { RANGE_PRESETS, type RangePreset } from '../chart/ranges'
import { REPLAY_SPEEDS, type ReplaySpeed } from '../chart/replay'
import type { SidePanelId } from '../sidePanels'
import { patchPanes } from './agentCommands'
import { scanWatchlist } from './scanRunner'
import { describeStrategy, parseStrategy } from '../chart/backtest'
import { backtestStore, DEFAULT_TEST_BARS, MAX_TEST_BARS, runBacktest } from './backtestRunner'
import { isTimeOfDay, scanStore, scheduleDaily } from './scanStore'
import { searchSymbols, SYMBOL_CATEGORIES } from './symbolSearch'
import type { PriceAlert } from './alerts'
import type { DrawingStore } from './drawingStore'
import {
  addIndicator,
  MAX_INDICATORS,
  removeIndicator,
  updateIndicator,
  type IndicatorSettings,
} from './indicatorSettings'
import { isLevels, MAX_LEVELS } from './levels'
import { isPicture, MAX_TABLE_TEXT } from './picture'
import { isDrawingKind, TOOLS } from '../chart/drawing/registry'
import { lookOf, templateStore } from './templateStore'
import { describeJournal, describePaper, journalNote, practiceOf, paperAccount, paperOrder, paperPosition } from './agentPaper'
import { THEMES, themeStore } from './theme'
import { normaliseLayoutName, removeSavedLayout, saveNamedLayout, type SavedLayout } from './savedLayouts'
import { normaliseSymbol } from './watchlistStore'

export interface Market {
  /** The pane's identity; keeping it keeps that chart's zoom and replay. */
  id?: string
  symbol: string
  interval: Interval
}

export type ReplayAction = 'toggle' | 'start' | 'stop' | 'play' | 'pause' | 'forward' | 'back' | 'speed'

export interface ReplayCommand {
  nonce: number
  action: ReplayAction
  speed?: ReplaySpeed
}

export interface ViewControls {
  zoomBy(factor: number): void
  scrollBy(bars: number): void
  reset(): void
  autoScale(): void
  toggleLog(): void
  readonly modes: { log: boolean }
}

export interface DrawingSettings {
  hidden: boolean
  locked: boolean
  magnet: MagnetMode
  tool: Tool
  keepDrawing: boolean
}

/** The app as the assistant sees it: what is on screen and how to change it. */
export interface AgentApp {
  charts: (Market & { lastCandle?: Candle; candles?: readonly Candle[]; replaying: boolean })[]
  active: number
  sync: LayoutSync
  chartType: ChartType
  indicators: IndicatorSettings
  watchlist: string[]
  alerts: PriceAlert[]
  savedLayouts: SavedLayout[]
  panel: SidePanelId | null
  drawing: DrawingSettings
  store: Pick<DrawingStore, 'get' | 'symbols' | 'commit' | 'undo' | 'redo' | 'isSaved'>
  setCharts(charts: Market[], active: number, sync?: LayoutSync): void
  setChartType(type: ChartType): void
  setIndicators(settings: IndicatorSettings): void
  setWatchlist(symbols: string[]): void
  setAlerts(alerts: PriceAlert[]): void
  setSavedLayouts(layouts: SavedLayout[]): void
  setPanel(panel: SidePanelId | null): void
  setPanelWidth(width: number): void
  setDrawing(settings: DrawingSettings): void
  view(chart: number): ViewControls | undefined
  /** Resolves once the range is on screen; rejects if something replaced it. */
  showRange(range: RangePreset): Promise<void>
  replay(chart: number, action: ReplayAction, speed?: ReplaySpeed): void
  /** False when there is no chart to capture. */
  screenshot(): boolean
}

type Args = Record<string, unknown>

const ok = { ok: true }

function oneOf<T extends string>(value: unknown, options: readonly T[], name: string): T {
  const match = options.find((option) => option === value)
  if (match === undefined) throw new Error(`${name} must be one of ${options.join(', ')}`)
  return match
}

function symbolOf(value: unknown): string {
  const symbol = typeof value === 'string' ? normaliseSymbol(value) : null
  if (!symbol) throw new Error(`"${String(value)}" is not a symbol such as BTCUSDT`)
  return symbol
}

function intervalOf(value: unknown): Interval {
  if (typeof value !== 'string' || !isInterval(value)) throw new Error(`Unknown interval ${String(value)}`)
  return value
}

function marketPatch(value: unknown): Partial<Market> {
  const { symbol, interval } = (value ?? {}) as Args
  return {
    ...(symbol === undefined ? {} : { symbol: symbolOf(symbol) }),
    ...(interval === undefined ? {} : { interval: intervalOf(interval) }),
  }
}

function finite(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${name} must be a number`)
  return value
}

function strings(value: unknown, name: string): string[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.every((entry) => typeof entry === 'string')) {
    throw new Error(`${name} must be a list of strings`)
  }
  return value
}

/** A 1-based chart number, defaulting to the active chart. */
function chartIndex(value: unknown, app: AgentApp): number {
  if (value === undefined) return app.active
  const index = finite(value, 'chart') - 1
  if (!app.charts[index]) throw new Error(`There is no chart ${String(value)}; ${app.charts.length} open.`)
  return index
}

function scanTool(args: Args, app: AgentApp): unknown {
  // Checked before anything is saved, so a refused call changes nothing.
  const asked = args.interval === undefined ? undefined : intervalOf(args.interval)
  if (args.daily !== undefined) {
    if (args.daily !== null && !isTimeOfDay(args.daily)) throw new Error('daily must be HH:MM, or null to stop')
    scanStore.update(scheduleDaily(args.daily, new Date()))
  }
  if (asked !== undefined) scanStore.update({ interval: asked })
  // Only asked to change the schedule.
  if (args.daily !== undefined && asked === undefined) return { ok: true, daily: args.daily }
  return scanWatchlist(app.watchlist, asked ?? scanStore.get().interval, app.store)
}

function backtestTool(args: Args, app: AgentApp): unknown {
  if (args.action === 'clear') {
    backtestStore.set(null)
    return ok
  }
  const strategy = parseStrategy(args.strategy)
  const chart = app.charts[app.active]
  if (!chart) throw new Error('No chart is open')
  const symbol = args.symbol === undefined ? chart.symbol : symbolOf(args.symbol)
  const interval = args.interval === undefined ? chart.interval : intervalOf(args.interval)
  const bars = args.bars === undefined ? DEFAULT_TEST_BARS : Math.floor(finite(args.bars, 'bars'))
  if (bars < 100 || bars > MAX_TEST_BARS) throw new Error(`bars must be from 100 to ${MAX_TEST_BARS}`)
  return runBacktest(symbol, interval, strategy, bars).then(({ result }) => {
    // Shown on the active chart, so it has to be on that market.
    if (chart.symbol !== symbol || chart.interval !== interval) {
      const charts = app.charts.map((other, i) => (i === app.active ? { ...other, symbol, interval } : other))
      app.setCharts(charts.map(({ id, symbol: s, interval: i }) => ({ ...(id ? { id } : {}), symbol: s, interval: i })), app.active)
    }
    const { trades, ...figures } = result
    return { symbol, interval, rules: describeStrategy(strategy), ...figures, tradeCount: trades.length, lastTrades: trades.slice(-10) }
  })
}

/** The replay being practised on, on the chart named or the active one. */
const practiceAt = (args: Args, app: AgentApp) => practiceOf(app.charts[chartIndex(args.chart, app)]?.id)

function checkCount(count: number): void {
  if (!(LAYOUT_COUNTS as readonly number[]).includes(count)) {
    throw new Error(`The grid holds ${LAYOUT_COUNTS.join(', ')} charts, not ${count}.`)
  }
}

const markets = (app: AgentApp): Market[] =>
  app.charts.map(({ id, symbol, interval }) => ({ ...(id ? { id } : {}), symbol, interval }))

const market = ({ symbol, interval }: Market): Market => ({ symbol, interval })

/** Gives new charts an id no other chart is using. */
export function withPaneIds<T extends Market>(charts: readonly T[]): (T & { id: string })[] {
  const used = new Set(charts.map((chart) => chart.id))
  let next = 1
  return charts.map((chart) => {
    if (chart.id) return { ...chart, id: chart.id }
    while (used.has(`pane-${next}`)) next += 1
    const id = `pane-${next}`
    used.add(id)
    return { ...chart, id }
  })
}

/** Each indicator's reading at the last candle, as the legend shows it. */
function indicatorValues(candles: readonly Candle[], indicators: IndicatorSettings): unknown[] {
  return indicators.map((indicator) => {
    const output = definition(indicator.type).compute(candles, indicator.params)
    const at = candles.length - 1
    const values = Object.fromEntries(output.lines.map((line) => [line.key, valueAt(line.values, at)]))
    if (output.histogram) values.histogram = valueAt(output.histogram, at)
    return { id: indicator.id, label: indicatorLabel(indicator), values }
  })
}

function describe(app: AgentApp): unknown {
  return {
    charts: app.charts.map((chart, i) => ({
      chart: i + 1,
      symbol: chart.symbol,
      interval: chart.interval,
      lastPrice: chart.lastCandle?.close,
      ...(chart.candles?.length ? { readings: indicatorValues(chart.candles, app.indicators) } : {}),
      ...(i === app.active ? { active: true } : {}),
      ...(chart.replaying ? { replaying: true } : {}),
    })),
    sync: { ...app.sync },
    chartType: app.chartType,
    theme: themeStore.get(),
    indicators: app.indicators,
    watchlist: app.watchlist,
    alerts: app.alerts.map(({ id, symbol, condition, price, status }) => ({ id, symbol, condition, price, status })),
    savedLayouts: app.savedLayouts.map((layout) => layout.name),
    panel: app.panel ?? 'none',
    drawings: app.drawing,
  }
}

/** Rejects what the app would silently ignore. */
function checkSettings(type: IndicatorType, change: Args): void {
  const { params, color } = change
  if (color !== undefined && !(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) {
    throw new Error('color must look like #2962ff')
  }
  if (params === undefined) return
  if (typeof params !== 'object' || params === null || Array.isArray(params)) {
    throw new Error('params must be an object')
  }
  const fields = definition(type).params
  for (const [key, value] of Object.entries(params as Args)) {
    const field = fields.find((candidate) => candidate.key === key)
    if (!field) throw new Error(`${type} takes ${fields.map((f) => f.key).join(', ') || 'no settings'}, not ${key}`)
    const number = finite(value, key)
    if (number < field.min || number > field.max || (field.integer && !Number.isInteger(number))) {
      throw new Error(`${key} must be ${field.integer ? 'a whole number ' : ''}from ${field.min} to ${field.max}`)
    }
  }
}

function changes(value: unknown, name: string): Args[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${name} must be a list`)
  return value as Args[]
}

function setIndicators(args: Args, app: AgentApp): unknown {
  let next = args.clear === true ? [] : app.indicators
  for (const id of strings(args.remove, 'remove')) {
    // An id removes one copy, a type removes every copy of it.
    const matching = next.filter((indicator) => indicator.id === id || indicator.type === id)
    if (matching.length === 0) throw new Error(`Nothing on the chart matches ${id}`)
    for (const indicator of matching) next = removeIndicator(next, indicator.id)
  }
  for (const change of changes(args.update, 'update')) {
    const target = next.find((indicator) => indicator.id === change.id)
    if (!target) throw new Error(`There is no indicator ${String(change.id)}; see get_workspace`)
    checkSettings(target.type, change)
    next = updateIndicator(next, target.id, change)
  }
  for (const change of changes(args.add, 'add')) {
    const type = oneOf(change.type, INDICATOR_TYPES, 'type')
    checkSettings(type, change)
    if (next.length >= MAX_INDICATORS) throw new Error(`The chart holds at most ${MAX_INDICATORS} indicators`)
    next = addIndicator(next, type, change)
  }
  app.setIndicators(next)
  return { indicators: next }
}

function picture(value: unknown): string {
  if (!isPicture(value)) throw new Error('picture must be a small data:image/… address')
  return value
}

function updateDrawings(args: Args, app: AgentApp): unknown {
  const symbol = args.symbol === undefined ? (app.charts[app.active]?.symbol ?? '') : symbolOf(args.symbol)
  const ids = new Set(strings(args.ids, 'ids'))
  const price = args.price_offset === undefined ? 0 : finite(args.price_offset, 'price_offset')
  const time = args.time_offset_ms === undefined ? 0 : finite(args.time_offset_ms, 'time_offset_ms')
  const { color, width } = args
  if (color !== undefined && !(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))) {
    throw new Error('color must look like #2962ff')
  }
  if (width !== undefined && !(typeof width === 'number' && width > 0 && width <= 16)) {
    throw new Error('width must be above 0 and at most 16')
  }
  if (args.levels !== undefined && !isLevels(args.levels)) throw new Error(`levels must be at most ${MAX_LEVELS} numbers`)
  const levels = args.levels === undefined ? undefined : [...new Set(args.levels as number[])].sort((a, b) => a - b)
  const patch = {
    ...(levels === undefined ? {} : { levels }),
    ...(color === undefined ? {} : { color }),
    ...(width === undefined ? {} : { width }),
    ...(args.style === undefined ? {} : { style: oneOf(args.style, ['solid', 'dashed', 'dotted'], 'style') }),
    ...(typeof args.text === 'string' ? { text: args.text.slice(0, MAX_TABLE_TEXT) } : {}),
    ...(args.picture === undefined ? {} : { src: picture(args.picture) }),
    ...(typeof args.locked === 'boolean' ? { locked: args.locked } : {}),
  }
  let updated = 0
  const next = app.store.get(symbol).map((drawing) => {
    // A locked drawing only changes when the request unlocks it.
    if (!ids.has(drawing.id) || (drawing.locked && args.locked !== false)) return drawing
    updated += 1
    const points = drawing.points.map((p) => ({ time: p.time + time, price: p.price + price }))
    if (points.some((p) => !Number.isFinite(p.time) || !Number.isFinite(p.price))) {
      throw new Error('That offset moves a drawing out of range.')
    }
    if (levels !== undefined && !TOOLS[drawing.kind].levels) throw new Error(`${drawing.kind} drawings have no levels`)
    if (patch.src !== undefined && drawing.kind !== 'image') throw new Error(`${drawing.kind} drawings hold no picture`)
    let saved = {}
    if (args.template !== undefined) {
      const template = templateStore.get(drawing.kind).named.find((other) => other.name === args.template)
      if (!template) throw new Error(`No ${drawing.kind} template named "${String(args.template)}"`)
      saved = { levels: undefined, ...template.look }
    }
    // Only a table has room for more than a line.
    const text = patch.text === undefined || TOOLS[drawing.kind].multiline ? {} : { text: patch.text.slice(0, 80) }
    return { ...drawing, ...saved, ...patch, ...text, points }
  })
  if (updated > 0) app.store.commit(symbol, next)
  return { symbol, updated, saved: app.store.isSaved() }
}

/** Saving takes the look of an existing drawing, as the toolbar does. */
function drawingTemplates(args: Args, app: AgentApp): unknown {
  const action = oneOf(args.action, ['list', 'save', 'delete', 'set_default', 'clear_default'], 'action')
  const kind = args.tool
  if (!isDrawingKind(kind)) throw new Error('tool must be a drawing tool id from list_tools')
  const look = (): ReturnType<typeof lookOf> => {
    const symbol = args.symbol === undefined ? (app.charts[app.active]?.symbol ?? '') : symbolOf(args.symbol)
    const drawing = app.store.get(symbol).find((other) => other.id === args.id && other.kind === kind)
    if (!drawing) throw new Error(`id must be a ${kind} drawing on ${symbol}`)
    return lookOf(drawing)
  }
  if (action === 'save') {
    if (!templateStore.save(kind, String(args.name ?? ''), look())) throw new Error('Give a name; a tool holds 20 templates')
  }
  if (action === 'delete') templateStore.remove(kind, String(args.name))
  if (action === 'set_default') templateStore.setDefault(kind, look())
  if (action === 'clear_default') templateStore.setDefault(kind, null)
  return { tool: kind, saved: templateStore.isSaved(), ...templateStore.get(kind) }
}

type Handler = (args: Args, app: AgentApp) => unknown

const ACTIONS: Record<WorkspaceAction, Handler> = {
  get_workspace: (_args, app) => describe(app),

  set_chart(args, app) {
    const patch = marketPatch(args)
    if (!patch.symbol && !patch.interval) throw new Error('pass a symbol, an interval, or both')
    const index = chartIndex(args.chart, app)
    const current = markets(app)
    const next = patchPanes(current, index, patch, app.sync)
    if (next.some((market, i) => market !== current[i])) app.setCharts(next, app.active)
    return { chart: index + 1, ...market(next[index] as Market) }
  },

  set_layout(args, app) {
    const charts = args.charts === undefined ? [] : args.charts
    if (!Array.isArray(charts)) throw new Error('charts must be a list')
    const count = args.count === undefined ? charts.length : finite(args.count, 'count')
    checkCount(count)
    if (charts.length > count) throw new Error('charts has more entries than count')
    const base = market(markets(app)[app.active] as Market)
    const next = Array.from({ length: count }, (_, i) => ({
      ...(markets(app)[i] ?? base),
      ...marketPatch(charts[i]),
    }))
    // Linked settings would overwrite the differences on the next change.
    const linked = (key: 'symbol' | 'interval', asked: unknown) =>
      typeof asked === 'boolean' ? asked : new Set(next.map((m) => m[key])).size > 1 ? false : app.sync[key]
    const sync = {
      ...app.sync,
      symbol: linked('symbol', args.sync_symbol),
      interval: linked('interval', args.sync_interval),
      crosshair: typeof args.sync_crosshair === 'boolean' ? args.sync_crosshair : app.sync.crosshair,
      time: typeof args.sync_time === 'boolean' ? args.sync_time : app.sync.time,
      dateRange: typeof args.sync_date_range === 'boolean' ? args.sync_date_range : app.sync.dateRange,
    }
    app.setCharts(next, Math.min(app.active, count - 1), sync)
    return { charts: next.map(market) }
  },

  open_chart(args, app) {
    checkCount(app.charts.length + 1)
    const patch = marketPatch(args)
    const current = markets(app)
    const added = { ...market(current[app.active] as Market), ...patch }
    const sync = {
      ...app.sync,
      symbol: app.sync.symbol && !patch.symbol,
      interval: app.sync.interval && !patch.interval,
    }
    app.setCharts([...current, added], current.length, sync)
    return { chart: current.length + 1, ...added }
  },

  close_chart(args, app) {
    if (app.charts.length === 1) throw new Error('This is the only chart, so it stays open.')
    checkCount(app.charts.length - 1)
    const index = chartIndex(args.chart, app)
    const next = markets(app).filter((_, i) => i !== index)
    const active = app.active > index ? app.active - 1 : Math.min(app.active, next.length - 1)
    app.setCharts(next, active)
    return { closed: index + 1, open: next.length }
  },

  focus_chart(args, app) {
    const index = chartIndex(args.chart, app)
    app.setCharts(markets(app), index)
    return { active: index + 1 }
  },

  set_chart_type(args, app) {
    if (!isChartType(args.type)) throw new Error('Unknown chart type')
    app.setChartType(args.type)
    return ok
  },

  set_indicators: setIndicators,

  get_paper: (args, app) => describePaper(args.practice ? practiceAt(args, app).desk : undefined),
  get_journal: (args) => describeJournal(args),
  scan_watchlist: scanTool,
  backtest: backtestTool,
  journal_note: journalNote,
  paper_order: (args, app) => paperOrder(args, args.practice ? practiceAt(args, app) : undefined),
  paper_position: (args, app) => paperPosition(args, args.practice ? practiceAt(args, app) : undefined),
  paper_account: paperAccount,

  set_theme(args) {
    const remembered = themeStore.set(oneOf(args.theme, THEMES, 'theme'))
    return { ...ok, remembered }
  },

  list_indicators(args) {
    const query = typeof args.query === 'string' ? args.query : ''
    return {
      indicators: searchIndicators(query).map((type) => {
        const { name, params } = definition(type)
        return { type, name, params: Object.fromEntries(params.map((p) => [p.key, p.value])) }
      }),
    }
  },

  control_view(args, app) {
    const action = oneOf(
      args.action,
      ['zoom_in', 'zoom_out', 'scroll', 'reset', 'auto_scale', 'log_scale', 'linear_scale'],
      'action',
    )
    const view = app.view(chartIndex(args.chart, app))
    if (!view) throw new Error('That chart is still loading.')
    if (action === 'zoom_in') view.zoomBy(0.6)
    else if (action === 'zoom_out') view.zoomBy(1.6)
    else if (action === 'scroll') view.scrollBy(finite(args.bars, 'bars'))
    else if (action === 'reset') view.reset()
    else if (action === 'auto_scale') view.autoScale()
    else if (view.modes.log !== (action === 'log_scale')) view.toggleLog()
    return ok
  },

  set_range(args, app) {
    return app.showRange(oneOf(args.range, RANGE_PRESETS, 'range')).then(() => ok)
  },

  replay(args, app) {
    const action = oneOf(args.action, ['start', 'stop', 'play', 'pause', 'forward', 'back', 'speed'], 'action')
    const speed = REPLAY_SPEEDS.find((value) => value === args.speed)
    if ((action === 'speed' || args.speed !== undefined) && speed === undefined) {
      throw new Error(`speed must be one of ${REPLAY_SPEEDS.join(', ')}`)
    }
    const index = chartIndex(args.chart, app)
    // Replay needs a bar to step from and one to step to.
    // A running replay has its own series and may be showing just one bar.
    const chart = app.charts[index]
    if (action !== 'stop' && !chart?.replaying && (chart?.candles?.length ?? 0) < 2) throw new Error('That chart is still loading.')
    app.replay(index, action, speed)
    return ok
  },

  manage_watchlist(args, app) {
    const add = strings(args.add, 'add').map(symbolOf)
    const remove = new Set(strings(args.remove, 'remove').map(symbolOf))
    const next = [...new Set([...app.watchlist, ...add])].filter((symbol) => !remove.has(symbol))
    app.setWatchlist(next)
    return { watchlist: next }
  },

  manage_alerts(args, app) {
    const remove = new Set(strings(args.remove, 'remove'))
    const requests = args.create === undefined ? [] : args.create
    if (!Array.isArray(requests)) throw new Error('create must be a list')
    const created = (requests as Args[]).map((request): PriceAlert => {
      const price = finite(request.price, 'price')
      if (price <= 0) throw new Error('price must be positive')
      return {
        id: randomId(),
        symbol: request.symbol === undefined ? (app.charts[app.active]?.symbol ?? '') : symbolOf(request.symbol),
        condition: oneOf(request.condition ?? 'crossing', ['crossing', 'above', 'below'], 'condition'),
        price,
        createdAt: Date.now(),
        status: 'active',
      }
    })
    const kept = app.alerts.filter((alert) => !remove.has(alert.id))
    app.setAlerts([...created, ...kept])
    return { created: created.map((alert) => alert.id), removed: app.alerts.length - kept.length }
  },

  manage_layouts(args, app) {
    const action = oneOf(args.action, ['save', 'apply', 'delete'], 'action')
    const name = typeof args.name === 'string' ? normaliseLayoutName(args.name) : ''
    if (!name) throw new Error('name is required')
    if (action === 'save') {
      app.setSavedLayouts(saveNamedLayout(app.savedLayouts, { name, panes: markets(app).map(market), sync: app.sync }))
      return ok
    }
    const saved = app.savedLayouts.find((layout) => layout.name.toLowerCase() === name.toLowerCase())
    if (!saved) throw new Error(`No saved layout called "${name}"`)
    if (action === 'delete') app.setSavedLayouts(removeSavedLayout(app.savedLayouts, saved.id))
    else app.setCharts(saved.panes.map((pane) => ({ ...pane })), 0, { ...saved.sync })
    return ok
  },

  update_drawings: updateDrawings,
  drawing_templates: drawingTemplates,

  history(args, app) {
    const action = oneOf(args.action, ['undo', 'redo'], 'action')
    const symbol = args.symbol === undefined ? (app.charts[app.active]?.symbol ?? '') : symbolOf(args.symbol)
    app.store[action](symbol)
    return { symbol, drawings: app.store.get(symbol).length }
  },

  drawing_settings(args, app) {
    const next = {
      hidden: typeof args.hidden === 'boolean' ? args.hidden : app.drawing.hidden,
      locked: typeof args.locked === 'boolean' ? args.locked : app.drawing.locked,
      magnet: args.magnet === undefined ? app.drawing.magnet : oneOf(args.magnet, ['off', 'weak', 'strong'], 'magnet'),
      tool:
        args.tool === undefined
          ? app.drawing.tool
          : oneOf(args.tool, ['cursor', 'measure', 'eraser', ...Object.keys(TOOLS)] as Tool[], 'tool'),
      keepDrawing: typeof args.keep_drawing === 'boolean' ? args.keep_drawing : app.drawing.keepDrawing,
    }
    app.setDrawing(next)
    return next
  },

  show_panel(args, app) {
    const panel = oneOf(args.panel, ['watchlist', 'alerts', 'objects', 'agent', 'trade', 'none'], 'panel')
    const width = args.width === undefined ? undefined : finite(args.width, 'width')
    app.setPanel(panel === 'none' ? null : panel)
    if (width !== undefined) app.setPanelWidth(width)
    return ok
  },

  search_symbols(args) {
    const category = oneOf(args.category ?? 'all', SYMBOL_CATEGORIES.map((entry) => entry.id), 'category')
    const query = typeof args.query === 'string' ? args.query : ''
    return { symbols: searchSymbols(query, category).map(({ symbol, name }) => ({ symbol, name })) }
  },

  save_screenshot(_args, app) {
    // A chart exists before its candles do, and would be captured empty.
    if (!app.charts[app.active]?.candles?.length || !app.screenshot()) throw new Error('That chart is still loading.')
    return { downloaded: true }
  },
}

/** Carries out one action. Errors explain themselves to the assistant. */
export function runWorkspaceAction(action: WorkspaceAction, args: Args, app: AgentApp): unknown {
  return ACTIONS[action](args, app)
}
