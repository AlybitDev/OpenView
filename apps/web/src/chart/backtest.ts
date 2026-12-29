/**
 * Runs a rule-based idea over past bars. A rule is judged on a finished bar and
 * filled at the next one's open, so nothing is known before it happened.
 */
import { atr, bollinger, ema, macd, rsi, sma, type Series } from './indicators'
import type { Candle } from './types'

export const SOURCES = [
  'open',
  'high',
  'low',
  'close',
  'volume',
  'sma',
  'ema',
  'rsi',
  'atr',
  'macd',
  'macd_signal',
  'bollinger_upper',
  'bollinger_middle',
  'bollinger_lower',
  'highest',
  'lowest',
  'volume_average',
] as const
export const OPERATORS = ['above', 'below', 'crosses_above', 'crosses_below'] as const

export type Source = (typeof SOURCES)[number]
export type Operand = number | { source: Source; period?: number }

export interface Rule {
  left: Operand
  op: (typeof OPERATORS)[number]
  right: Operand
}

export interface Strategy {
  side: 'long' | 'short'
  /** All must hold to get in. */
  entry: Rule[]
  /** Any one gets out. */
  exit: Rule[]
  stopPercent?: number
  targetPercent?: number
}

export interface BacktestTrade {
  entryTime: number
  entry: number
  exitTime: number
  exit: number
  reason: 'rule' | 'stop' | 'target' | 'end'
  /** Return on the trade after commission, in percent. */
  percent: number
}

export interface BacktestResult {
  trades: BacktestTrade[]
  wins: number
  winRate: number
  /** Compounded return of taking every trade with the whole account, in percent. */
  totalPercent: number
  /** The deepest fall from a peak, marked at each close, in percent. */
  maxDrawdown: number
  /** Buying at the start and holding, in percent. */
  holdPercent: number
  bars: number
  from: number
  to: number
}

const DEFAULT_PERIOD: Partial<Record<Source, number>> = {
  sma: 20,
  ema: 20,
  rsi: 14,
  atr: 14,
  bollinger_upper: 20,
  bollinger_middle: 20,
  bollinger_lower: 20,
  highest: 20,
  lowest: 20,
  volume_average: 20,
}

const MAX_RULES = 8

function parseOperand(value: unknown): Operand {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const { source, period } = (value ?? {}) as { source?: unknown; period?: unknown }
  if (!SOURCES.includes(source as Source)) {
    throw new Error(`Each side of a rule is a number or {source, period}; sources: ${SOURCES.join(', ')}`)
  }
  if (period === undefined) return { source: source as Source }
  if (source === 'macd' || source === 'macd_signal') throw new Error('MACD is fixed at 12, 26, 9; leave out its period')
  if (typeof period !== 'number' || !Number.isInteger(period) || period < 1 || period > 400) {
    throw new Error('period must be a whole number from 1 to 400')
  }
  return { source: source as Source, period }
}

function parseRules(value: unknown, name: string): Rule[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > MAX_RULES) throw new Error(`${name} must be a list of up to ${MAX_RULES} rules`)
  return value.map((rule: unknown) => {
    const { left, op, right } = (rule ?? {}) as { left?: unknown; op?: unknown; right?: unknown }
    if (!OPERATORS.includes(op as Rule['op'])) throw new Error(`op must be one of ${OPERATORS.join(', ')}`)
    return { left: parseOperand(left), op: op as Rule['op'], right: parseOperand(right) }
  })
}

function parsePercent(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !(value > 0 && value < 100)) throw new Error(`${name} must be between 0 and 100`)
  return value
}

export function parseStrategy(value: unknown): Strategy {
  const input = (value ?? {}) as Record<string, unknown>
  const side = input.side ?? 'long'
  if (side !== 'long' && side !== 'short') throw new Error('side must be long or short')
  const entry = parseRules(input.entry, 'entry')
  const exit = parseRules(input.exit, 'exit')
  const stopPercent = parsePercent(input.stop_percent, 'stop_percent')
  const targetPercent = parsePercent(input.target_percent, 'target_percent')
  if (entry.length === 0) throw new Error('entry needs at least one rule')
  if (exit.length === 0 && stopPercent === undefined && targetPercent === undefined) {
    throw new Error('Say when to get out: an exit rule, stop_percent or target_percent')
  }
  return {
    side,
    entry,
    exit,
    ...(stopPercent === undefined ? {} : { stopPercent }),
    ...(targetPercent === undefined ? {} : { targetPercent }),
  }
}

const periodOf = (operand: Exclude<Operand, number>): number => operand.period ?? DEFAULT_PERIOD[operand.source] ?? 1

/** The extreme of the `period` bars before each bar, which it can break. */
function extreme(candles: readonly Candle[], period: number, pick: (a: number, b: number) => number, key: 'high' | 'low') {
  return candles.map((_, i) =>
    i < period ? null : candles.slice(i - period, i).reduce((best, c) => pick(best, c[key]), candles[i - 1]?.[key] ?? 0),
  )
}

function series(candles: readonly Candle[], operand: Operand): Series {
  if (typeof operand === 'number') return candles.map(() => operand)
  const { source } = operand
  const period = periodOf(operand)
  if (source === 'open' || source === 'high' || source === 'low' || source === 'close' || source === 'volume') {
    return candles.map((candle) => candle[source])
  }
  const closes = candles.map((candle) => candle.close)
  if (source === 'sma') return sma(closes, period)
  if (source === 'ema') return ema(closes, period)
  if (source === 'rsi') return rsi(closes, period)
  if (source === 'atr') return atr(candles, period)
  if (source === 'macd') return macd(closes).macd
  if (source === 'macd_signal') return macd(closes).signal
  if (source === 'volume_average') return sma(candles.map((candle) => candle.volume), period)
  if (source === 'highest') return extreme(candles, period, Math.max, 'high')
  if (source === 'lowest') return extreme(candles, period, Math.min, 'low')
  const bands = bollinger(closes, period)
  return source === 'bollinger_upper' ? bands.upper : source === 'bollinger_lower' ? bands.lower : bands.middle
}

function compile(candles: readonly Candle[], rule: Rule): (i: number) => boolean {
  const left = series(candles, rule.left)
  const right = series(candles, rule.right)
  return (i) => {
    const a = left[i]
    const b = right[i]
    if (a === null || a === undefined || b === null || b === undefined) return false
    if (rule.op === 'above') return a > b
    if (rule.op === 'below') return a < b
    const pa = left[i - 1]
    const pb = right[i - 1]
    if (pa === null || pa === undefined || pb === null || pb === undefined) return false
    return rule.op === 'crosses_above' ? pa <= pb && a > b : pa >= pb && a < b
  }
}

export function backtest(candles: readonly Candle[], strategy: Strategy, commissionPercent = 0.1): BacktestResult {
  const entry = strategy.entry.map((rule) => compile(candles, rule))
  const exit = strategy.exit.map((rule) => compile(candles, rule))
  const way = strategy.side === 'long' ? 1 : -1
  const fee = commissionPercent / 100
  const trades: BacktestTrade[] = []
  let open: { price: number; time: number } | null = null
  let equity = 1
  let peak = 1
  let drawdown = 0

  const gain = (from: number, to: number) => ((to - from) / from) * way - fee - (fee * to) / from
  const close = (price: number, time: number, reason: BacktestTrade['reason']) => {
    if (!open) return
    const result = gain(open.price, price)
    // A short can lose more than it put in; the account stops at nothing.
    equity = Math.max(0, equity * (1 + result))
    trades.push({ entryTime: open.time, entry: open.price, exitTime: time, exit: price, reason, percent: result * 100 })
    open = null
  }

  for (let i = 1; i < candles.length; i += 1) {
    const bar = candles[i] as Candle
    // What the bar before decided happens at this open.
    let left = false
    if (open && exit.some((holds) => holds(i - 1))) {
      close(bar.open, bar.time, 'rule')
      left = true
    }
    // With nothing left there is nothing to trade with.
    if (!open && !left && equity > 0 && entry.every((holds) => holds(i - 1))) open = { price: bar.open, time: bar.time }

    if (open) {
      const stop = strategy.stopPercent === undefined ? null : open.price * (1 - (way * strategy.stopPercent) / 100)
      const target = strategy.targetPercent === undefined ? null : open.price * (1 + (way * strategy.targetPercent) / 100)
      const worst = way > 0 ? bar.low : bar.high
      const best = way > 0 ? bar.high : bar.low
      // A bar that opens past the target has filled it before anything else happens.
      if (target !== null && (bar.open - target) * way >= 0) {
        close(bar.open, bar.time, 'target')
      } else if (stop !== null && (worst - stop) * way <= 0) {
        // A bar that reaches both is read the unlucky way: the stop first.
        // A gap past the stop fills where the market opened.
        close((bar.open - stop) * way < 0 ? bar.open : stop, bar.time, 'stop')
      } else if (target !== null && (best - target) * way >= 0) {
        close(target, bar.time, 'target')
      }
    }

    const marked = open ? Math.max(0, equity * (1 + gain(open.price, bar.close))) : equity
    peak = Math.max(peak, marked)
    drawdown = Math.max(drawdown, (peak - marked) / peak)
  }

  const last = candles.at(-1)
  // Counted at the last price, so a losing trade still open is not hidden.
  if (last) close(last.close, last.time, 'end')

  const first = candles[0]
  const wins = trades.filter((trade) => trade.percent > 0).length
  return {
    trades,
    wins,
    winRate: trades.length === 0 ? 0 : (wins / trades.length) * 100,
    totalPercent: (equity - 1) * 100,
    maxDrawdown: drawdown * 100,
    holdPercent: first && last ? ((last.close - first.open) / first.open) * 100 : 0,
    bars: candles.length,
    from: first?.time ?? 0,
    to: last?.time ?? 0,
  }
}

const NAMES: Partial<Record<Source, string>> = {
  sma: 'SMA',
  ema: 'EMA',
  rsi: 'RSI',
  atr: 'ATR',
  macd: 'MACD',
  macd_signal: 'MACD signal',
  bollinger_upper: 'upper Bollinger band',
  bollinger_middle: 'middle Bollinger band',
  bollinger_lower: 'lower Bollinger band',
  highest: 'the high of bars',
  lowest: 'the low of bars',
  volume_average: 'average volume',
}

const operandText = (operand: Operand): string =>
  typeof operand === 'number'
    ? String(operand)
    : `${NAMES[operand.source] ?? operand.source}${DEFAULT_PERIOD[operand.source] === undefined ? '' : ` ${periodOf(operand)}`}`

const ruleText = (rule: Rule): string =>
  `${operandText(rule.left)} ${rule.op.replace('_', ' ')} ${operandText(rule.right)}`

/** The rules as they were understood, for the trader to check against their idea. */
export function describeStrategy(strategy: Strategy): string[] {
  const exits = [
    ...(strategy.exit.length === 0 ? [] : [`when ${strategy.exit.map(ruleText).join(' or ')}`]),
    ...(strategy.stopPercent === undefined ? [] : [`at a ${strategy.stopPercent}% stop`]),
    ...(strategy.targetPercent === undefined ? [] : [`at a ${strategy.targetPercent}% target`]),
  ]
  return [
    `${strategy.side === 'long' ? 'Buy' : 'Sell short'} when ${strategy.entry.map(ruleText).join(' and ')}`,
    `Get out ${exits.join(', or ')}`,
  ]
}
