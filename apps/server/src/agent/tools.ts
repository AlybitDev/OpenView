import {
  findLevels,
  INTERVALS,
  isInterval,
  type AgentDrawing,
  type Interval,
  type WorkspaceAction,
} from '@openview/shared'
import { parseCandlesQuery } from '../market/query.ts'
import type { CandleSource } from '../market/types.ts'
import type { AgentBridge } from './bridge.ts'

export interface ToolContext {
  bridge: Pick<AgentBridge, 'call'>
  /** Set by the chat panel, so Stop also ends work in progress. */
  signal?: AbortSignal
  candles: CandleSource
}

type Args = Record<string, unknown>

export interface Tool {
  name: string
  description: string
  inputSchema: { type: 'object'; properties: Args; required?: string[] }
  run(args: Args, context: ToolContext): Promise<unknown>
}

const LEVEL_COLORS = { support: '#26a69a', resistance: '#ef5350', neutral: '#2962ff' } as const

const isRecord = (value: unknown): value is Args =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function optionalSymbol(args: Args): string | undefined {
  if (args.symbol === undefined) return undefined
  const symbol = typeof args.symbol === 'string' ? args.symbol.trim().toUpperCase() : ''
  if (!/^[A-Z0-9]{2,20}$/.test(symbol)) throw new Error('symbol must look like BTCUSDT')
  return symbol
}

function optionalInterval(args: Args): Interval | undefined {
  if (args.interval === undefined) return undefined
  if (typeof args.interval !== 'string' || !isInterval(args.interval)) {
    throw new Error(`interval must be one of ${INTERVALS.join(', ')}`)
  }
  return args.interval
}

function list(value: unknown, name: string): Args[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 50 || !value.every(isRecord)) {
    throw new Error(`${name} must be a list of 1 to 50 objects`)
  }
  return value
}

function price(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error('price must be a positive number')
  }
  return value
}

/** Accepts milliseconds or an ISO date string. */
function time(value: unknown): number | undefined {
  if (value === undefined) return undefined
  const ms = typeof value === 'string' ? Date.parse(value) : value
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new Error('time must be ms or an ISO date')
  return ms
}

function drawing(raw: Args): AgentDrawing {
  if (typeof raw.tool !== 'string') throw new Error('each drawing needs a tool id; see list_tools')
  const { style, color, width, text } = raw
  return {
    tool: raw.tool,
    points: list(raw.points, 'points').map((point) => {
      const at = time(point.time)
      return { price: price(point.price), ...(at === undefined ? {} : { time: at }) }
    }),
    ...(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color) ? { color } : {}),
    ...(typeof width === 'number' && width > 0 && width <= 16 ? { width } : {}),
    ...(style === 'solid' || style === 'dashed' || style === 'dotted' ? { style } : {}),
    ...(typeof text === 'string' ? { text: text.slice(0, raw.tool === 'table' ? 400 : 80) } : {}),
  }
}

/** Stops this caller waiting; the load itself is shared and carries on. */
function abortable<T>(work: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return work
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason)
    if (signal.aborted) stop()
    else signal.addEventListener('abort', stop, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

/** Reads candles for the arguments, defaulting to what the open chart shows. */
async function loadCandles(args: Args, context: ToolContext) {
  let symbol = optionalSymbol(args)
  let interval = optionalInterval(args)
  if (!symbol || !interval) {
    const asking = context.bridge.call({ type: 'get_chart' })
    const chart = (await abortable(asking, context.signal)) as { symbol: string; interval: Interval }
    symbol ??= chart.symbol
    interval ??= chart.interval
  }
  context.signal?.throwIfAborted()
  const endTime = time(args.end_time)
  const query = parseCandlesQuery({ symbol, interval, limit: args.limit ?? 300, endTime })
  if (!query.ok) throw new Error(query.message)
  const loading = context.candles.fetchCandles(query.value)
  return { symbol, interval, candles: await abortable(loading, context.signal) }
}

const symbolProperty = { type: 'string', description: 'Market such as BTCUSDT. Defaults to the open chart.' }
const intervalProperty = { type: 'string', enum: [...INTERVALS] }
const limitProperty = { type: 'integer', minimum: 1, maximum: 1000, description: 'Bars to read; default 300.' }

export const TOOLS: Tool[] = [
  {
    name: 'get_chart',
    description: 'What the user is looking at: symbol, interval, last price and drawings.',
    inputSchema: { type: 'object', properties: {} },
    run: (_args, { bridge }) => bridge.call({ type: 'get_chart' }),
  },
  {
    name: 'get_candles',
    description: 'OHLCV bars as [time ms, open, high, low, close, volume], oldest first.',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: symbolProperty,
        interval: intervalProperty,
        limit: limitProperty,
        end_time: { type: ['number', 'string'], description: 'Latest bar time, to page back through history.' },
      },
    },
    run: async (args, context) => {
      const { symbol, interval, candles } = await loadCandles(args, context)
      const rows = candles.map((c) => [c.time, c.open, c.high, c.low, c.close, c.volume])
      return { symbol, interval, candles: rows }
    },
  },
  {
    name: 'find_levels',
    description:
      'Candidate support and resistance levels from swing highs and lows. Does not draw; pass the ones you choose to draw_levels.',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: symbolProperty,
        interval: intervalProperty,
        limit: limitProperty,
        max: { type: 'integer', minimum: 1, maximum: 20, description: 'Levels to return; default 6.' },
      },
    },
    run: async (args, context) => {
      const { symbol, interval, candles } = await loadCandles(args, context)
      const max = typeof args.max === 'number' ? Math.min(20, Math.max(1, Math.floor(args.max))) : 6
      return { symbol, interval, lastClose: candles.at(-1)?.close, levels: findLevels(candles, max) }
    },
  },
  {
    name: 'draw_levels',
    description: 'Draw labelled horizontal support or resistance lines on the chart.',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: symbolProperty,
        levels: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              price: { type: 'number' },
              kind: { type: 'string', enum: Object.keys(LEVEL_COLORS) },
              label: { type: 'string' },
            },
            required: ['price'],
          },
        },
      },
      required: ['levels'],
    },
    run: (args, { bridge }) => {
      const symbol = optionalSymbol(args)
      const drawings = list(args.levels, 'levels').map((level): AgentDrawing => {
        const kind = level.kind === 'support' || level.kind === 'resistance' ? level.kind : 'neutral'
        const fallback = kind === 'neutral' ? undefined : kind === 'support' ? 'Support' : 'Resistance'
        const text = typeof level.label === 'string' ? level.label.slice(0, 80) : fallback
        return {
          tool: 'horizontal',
          points: [{ price: price(level.price) }],
          color: LEVEL_COLORS[kind],
          ...(text ? { text } : {}),
        }
      })
      return bridge.call({ type: 'draw', drawings, ...(symbol ? { symbol } : {}) })
    },
  },
  {
    name: 'draw',
    description:
      'Draw with any chart tool: trendline, ray, rectangle, fibonacci, parallel-channel, arrow, text, long-position and more (see list_tools). Points are in click order.',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: symbolProperty,
        drawings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              tool: { type: 'string' },
              points: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    time: { description: 'ms since the epoch or ISO date; default newest candle' },
                    price: { type: 'number' },
                  },
                  required: ['price'],
                },
              },
              color: { type: 'string', description: '#rrggbb' },
              width: { type: 'number' },
              style: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
              text: { type: 'string', description: 'Label shown with the drawing' },
            },
            required: ['tool', 'points'],
          },
        },
      },
      required: ['drawings'],
    },
    run: (args, { bridge }) => {
      const symbol = optionalSymbol(args)
      const drawings = list(args.drawings, 'drawings').map(drawing)
      return bridge.call({ type: 'draw', drawings, ...(symbol ? { symbol } : {}) })
    },
  },
  {
    name: 'list_tools',
    description: 'Every drawing tool id and how many points it needs.',
    inputSchema: { type: 'object', properties: {} },
    run: (_args, { bridge }) => bridge.call({ type: 'list_tools' }),
  },
  {
    name: 'list_drawings',
    description: 'Drawings saved for a market, with ids and who drew them.',
    inputSchema: { type: 'object', properties: { symbol: symbolProperty } },
    run: (args, { bridge }) => {
      const symbol = optionalSymbol(args)
      return bridge.call({ type: 'list_drawings', ...(symbol ? { symbol } : {}) })
    },
  },
  {
    name: 'remove_drawings',
    description:
      'Remove drawings by id. Without ids, removes only what the assistant drew. Locked drawings stay; the user can undo.',
    inputSchema: {
      type: 'object',
      properties: { symbol: symbolProperty, ids: { type: 'array', items: { type: 'string' } } },
    },
    run: (args, { bridge }) => {
      const symbol = optionalSymbol(args)
      const { ids } = args
      if (ids !== undefined && !(Array.isArray(ids) && ids.every((id) => typeof id === 'string'))) {
        throw new Error('ids must be a list of strings')
      }
      return bridge.call({ type: 'remove', ...(symbol ? { symbol } : {}), ...(ids ? { ids } : {}) })
    },
  },
  ...workspaceTools(),
]

/** Validates a call and runs it; both the MCP endpoint and the chat use this. */
export async function callTool(tool: Tool, args: unknown, context: ToolContext): Promise<unknown> {
  // A misspelled or mistyped argument must not silently widen what a tool does.
  if (!isRecord(args)) throw new Error('arguments must be an object')
  const unknown = Object.keys(args).filter((key) => !(key in tool.inputSchema.properties))
  if (unknown.length > 0) throw new Error(`Unknown argument: ${unknown.join(', ')}`)
  return tool.run(args, context)
}

/** Tools the browser carries out; it owns the state, so it checks the values. */
function workspaceTools(): Tool[] {
  const chart = { type: 'integer', minimum: 1, description: 'Chart number from get_workspace; default the active one.' }
  const text = { type: 'string' }
  const numberOrNull = { type: ['number', 'null'] }
  const flag = { type: 'boolean' }
  const practice = { type: 'boolean', description: 'Use the practice account of a chart in bar replay, priced by the bars shown.' }
  const number = { type: 'number' }
  const texts = { type: 'array', items: text }
  const choice = (...values: string[]) => ({ type: 'string', enum: values })
  const market = {
    type: 'object',
    properties: { symbol: symbolProperty, interval: intervalProperty },
  }

  const tool = (
    name: WorkspaceAction,
    description: string,
    properties: Args = {},
    required: string[] = [],
  ): Tool => ({
    name,
    description,
    inputSchema: { type: 'object', properties, ...(required.length > 0 ? { required } : {}) },
    run: (args, { bridge }) => bridge.call({ type: 'workspace', action: name, args }),
  })

  return [
    tool(
      'get_workspace',
      'Everything on screen: open charts with their latest indicator values, chart style, indicators, watchlist, alerts, saved layouts, open panel and replay.',
    ),
    tool('set_chart', 'Switch a chart to another market or interval.', {
      symbol: symbolProperty,
      interval: intervalProperty,
      chart,
    }),
    tool(
      'set_layout',
      'Arrange several charts at once, e.g. four markets in a grid. Any number of charts from 1 to 16.',
      {
        count: { type: 'integer', description: 'Number of charts; default the length of charts.' },
        charts: { type: 'array', items: market, description: 'Market and interval per chart, in order.' },
        sync_symbol: flag,
        sync_interval: flag,
        sync_crosshair: flag,
        sync_time: flag,
        sync_date_range: flag,
      },
    ),
    tool('open_chart', 'Add one more chart to the grid and make it active.', {
      symbol: symbolProperty,
      interval: intervalProperty,
    }),
    tool('close_chart', 'Close one chart.', { chart }),
    tool('focus_chart', 'Make a chart the active one.', { chart }, ['chart']),
    tool(
      'set_chart_type',
      'Change how price is drawn.',
      {
        type: choice(
          'candles',
          'hollow',
          'bars',
          'heikin-ashi',
          'line',
          'line-markers',
          'step',
          'area',
          'hlc-area',
          'baseline',
          'columns',
          'high-low',
        ),
      },
      ['type'],
    ),
    tool(
      'set_indicators',
      'Add, change or remove chart indicators. Several copies of one type are allowed. Types and settings: list_indicators; ids: get_workspace.',
      {
        add: {
          type: 'array',
          items: {
            type: 'object',
            properties: { type: text, params: { type: 'object' }, color: text },
            required: ['type'],
          },
        },
        update: {
          type: 'array',
          items: { type: 'object', properties: { id: text, params: { type: 'object' }, color: text }, required: ['id'] },
        },
        remove: { type: 'array', items: text, description: 'Indicator ids, or a type to remove all its copies.' },
        clear: flag,
      },
    ),
    tool('get_paper', 'The paper (simulated) trading account: funds, positions, working orders and recent trades.', {
      practice,
      chart,
    }),
    tool(
      'backtest',
      'Test a trading idea on past bars and mark its trades on the chart. Turn the user’s words into rules: entry rules must all hold, any exit rule gets out. Each side of a rule is a number or {source, period}; sources: open, high, low, close, volume, sma, ema, rsi, atr, macd, macd_signal, bollinger_upper, bollinger_middle, bollinger_lower, highest, lowest (of the bars before), volume_average. op: above, below, crosses_above, crosses_below. “Drops below” is crosses_below. Signals fill at the next open with 0.1% commission a side. Tell the user how you read anything ambiguous.',
      {
        action: choice('run', 'clear'),
        strategy: {
          type: 'object',
          properties: {
            side: choice('long', 'short'),
            entry: { type: 'array', items: { type: 'object' } },
            exit: { type: 'array', items: { type: 'object' } },
            stop_percent: number,
            target_percent: number,
          },
        },
        symbol: symbolProperty,
        interval: intervalProperty,
        bars: { type: 'integer', minimum: 100, maximum: 5000, description: 'History to test; default 1000.' },
      },
    ),
    tool(
      'scan_watchlist',
      'Check every market on the watchlist for breakouts, oversold or overbought, nearby levels, volume spikes and EMA crosses; lists those worth a look and draws their levels. `daily` schedules it (HH:MM, user’s time; null stops) and runs while the app is open.',
      { interval: intervalProperty, daily: { type: ['string', 'null'] } },
    ),
    tool(
      'get_journal',
      'The paper trade journal: each trade with its reason, exit and how the stop moved, plus win rate and habits. Use it to review the user’s trading. Returns 30 trades, newest first; pass offset for older ones.',
      { offset: { type: 'integer', description: 'How many of the newest trades to skip.' } },
    ),
    tool('journal_note', 'Write the reason on a journal entry, when the user tells you why they traded.', { id: text, reason: text }, [
      'id',
      'reason',
    ]),
    tool(
      'paper_order',
      'Place, change or cancel a simulated order; no real money or exchange is involved. Only trade when asked to. Placing needs symbol, side and qty (in base units); limit and stop orders need price.',
      {
        action: choice('place', 'cancel', 'modify'),
        id: text,
        symbol: symbolProperty,
        side: choice('buy', 'sell'),
        type: choice('market', 'limit', 'stop'),
        qty: number,
        price: number,
        take_profit: numberOrNull,
        stop_loss: numberOrNull,
        reason: { type: 'string', description: 'Why the trade is taken, for the journal.' },
        practice,
        chart,
      },
      ['action'],
    ),
    tool(
      'paper_position',
      'Close or reverse a simulated position, or set its take profit and stop loss (null removes one).',
      {
        action: choice('close', 'reverse', 'protect'),
        symbol: symbolProperty,
        take_profit: numberOrNull,
        stop_loss: numberOrNull,
        practice,
        chart,
      },
      ['action', 'symbol'],
    ),
    tool(
      'paper_account',
      'Set the simulated leverage and commission, or reset the account. A reset erases its history for good: confirm with the user first.',
      { action: choice('settings', 'reset'), starting_balance: number, leverage: number, commission: number },
      ['action'],
    ),
    tool('set_theme', 'Switch between the dark and the white glass theme.', { theme: choice('dark', 'light') }, ['theme']),
    tool('list_indicators', 'The indicators available, with their settings and defaults.', { query: text }),
    tool(
      'control_view',
      'Zoom, scroll or rescale a chart. scroll: negative bars go back in time.',
      {
        action: choice('zoom_in', 'zoom_out', 'scroll', 'reset', 'auto_scale', 'log_scale', 'linear_scale'),
        bars: number,
        chart,
      },
      ['action'],
    ),
    tool(
      'set_range',
      'Show a time span on the active chart (switches to a fitting interval).',
      { range: choice('1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'All') },
      ['range'],
    ),
    tool(
      'replay',
      'Bar replay on a chart: start or stop it, play, pause, step, or set the speed.',
      { action: choice('start', 'stop', 'play', 'pause', 'forward', 'back', 'speed'), speed: number, chart },
      ['action'],
    ),
    tool('manage_watchlist', 'Add or remove watchlist symbols.', { add: texts, remove: texts }),
    tool('manage_alerts', 'Create price alerts or delete them by id.', {
      create: {
        type: 'array',
        items: {
          type: 'object',
          properties: { symbol: symbolProperty, price: number, condition: choice('crossing', 'above', 'below') },
          required: ['price'],
        },
      },
      remove: texts,
    }),
    tool(
      'manage_layouts',
      'Save the current grid under a name, or apply or delete a saved one.',
      { action: choice('save', 'apply', 'delete'), name: text },
      ['action', 'name'],
    ),
    tool(
      'update_drawings',
      'Restyle, relabel, lock or move drawings by id.',
      {
        symbol: symbolProperty,
        ids: texts,
        color: text,
        width: number,
        style: choice('solid', 'dashed', 'dotted'),
        text,
        locked: flag,
        levels: { type: 'array', items: number, description: 'Ratios a Fibonacci, pitchfan or Gann drawing shows.' },
        picture: { type: 'string', description: 'For an image drawing: a data:image/… address under 300k characters.' },
        template: { type: 'string', description: 'Apply a saved template of the drawing\'s tool.' },
        price_offset: { type: 'number', description: 'Move up (positive) or down by this much.' },
        time_offset_ms: number,
      },
      ['ids'],
    ),
    tool(
      'drawing_templates',
      'Saved looks per drawing tool. save and set_default copy the look of the drawing given by id; apply one with update_drawings.',
      {
        action: choice('list', 'save', 'delete', 'set_default', 'clear_default'),
        tool: { type: 'string', description: 'Tool id from list_tools.' },
        name: text,
        id: text,
        symbol: symbolProperty,
      },
      ['action', 'tool'],
    ),
    tool('history', 'Undo or redo the last drawing change.', { action: choice('undo', 'redo'), symbol: symbolProperty }, [
      'action',
    ]),
    tool('drawing_settings', 'Hide or lock all drawings, set the magnet, or hand the user a drawing tool.', {
      tool: { type: 'string', description: 'cursor, measure, eraser, or a tool id from list_tools.' },
      keep_drawing: flag,
      hidden: flag,
      locked: flag,
      magnet: choice('off', 'weak', 'strong'),
    }),
    tool(
      'show_panel',
      'Open a side panel, or close it with "none".',
      { panel: choice('watchlist', 'alerts', 'objects', 'agent', 'trade', 'none'), width: number },
      ['panel'],
    ),
    tool('save_screenshot', 'Download the active chart as a PNG.'),
    tool('search_symbols', 'The markets the symbol picker offers; any other exchange symbol also works.', {
      query: text,
      category: choice('all', 'majors', 'layer1', 'defi', 'meme', 'stablecoins'),
    }),
  ]
}
