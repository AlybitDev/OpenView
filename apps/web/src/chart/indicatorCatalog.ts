/**
 * Every indicator the chart offers: what it is called, what can be set, and how
 * it is drawn. The chart, the settings window and the assistant all read this.
 */
import { atr, bollinger, ema, macd, rsi, sma, stochastic, vwap, type Series } from './indicators'
import * as more from './indicatorsExtra'
import type { OverlaySeries } from './render'
import type { StudyPane } from './studies'
import type { Candle } from './types'

export const INDICATOR_GROUPS = ['Moving averages', 'Trend', 'Momentum', 'Volatility', 'Volume'] as const

export interface IndicatorParam {
  key: string
  label: string
  value: number
  min: number
  max: number
  /** Whole numbers only; false for multipliers and steps. */
  integer: boolean
}

export interface IndicatorLine {
  key: string
  /** Appended to the indicator's name in the legend. */
  label?: string
  values: Series
  /** Fixed colour; lines without one take the indicator's own. */
  color?: string
  dots?: boolean
  /** Shade between this line and an earlier one. */
  fillTo?: string
}

export interface IndicatorOutput {
  lines: IndicatorLine[]
  histogram?: Series
  domain?: { min: number; max: number }
  guides?: readonly number[]
}

export interface IndicatorDefinition {
  name: string
  short: string
  group: (typeof INDICATOR_GROUPS)[number]
  /** Over the price, in a pane underneath, or the volume bars. */
  place: 'price' | 'pane' | 'volume'
  color: string
  params: readonly IndicatorParam[]
  compute(candles: readonly Candle[], params: Record<string, number>): IndicatorOutput
}

export const MAX_PERIOD = 400

const period = (value: number, key = 'period', label = 'Period'): IndicatorParam => ({
  key,
  label,
  value,
  min: 1,
  max: MAX_PERIOD,
  integer: true,
})
const factor = (value: number, key: string, label: string, max = 20): IndicatorParam => ({
  key,
  label,
  value,
  min: 0.001,
  max,
  integer: false,
})

const UP = '#26a69a'
const DOWN = '#ef5350'
const SECOND = '#f2a65a'

const closes = (candles: readonly Candle[]) => candles.map((candle) => candle.close)
const single = (values: Series): IndicatorOutput => ({ lines: [{ key: 'value', values }] })
const percent = (lines: IndicatorLine[], low: number, high: number): IndicatorOutput => ({
  lines,
  domain: { min: 0, max: 100 },
  guides: [low, high],
})
const band = (upper: Series, middle: Series, lower: Series): IndicatorOutput => ({
  lines: [
    { key: 'upper', label: 'upper', values: upper },
    { key: 'middle', values: middle },
    { key: 'lower', label: 'lower', values: lower, fillTo: 'upper' },
  ],
})

/** A moving average or other single line with one period. */
function simple(
  name: string,
  short: string,
  group: IndicatorDefinition['group'],
  place: IndicatorDefinition['place'],
  color: string,
  length: number,
  calculate: (candles: readonly Candle[], period: number) => Series,
): IndicatorDefinition {
  return {
    name,
    short,
    group,
    place,
    color,
    params: [period(length)],
    compute: (candles, p) => single(calculate(candles, p.period as number)),
  }
}

const average = (name: string, short: string, color: string, length: number, fn: (v: number[], n: number) => Series) =>
  simple(name, short, 'Moving averages', 'price', color, length, (candles, n) => fn(closes(candles), n))

export const INDICATORS = {
  sma: average('Simple moving average', 'SMA', '#58a6ff', 20, sma),
  ema: average('Exponential moving average', 'EMA', '#f0b90b', 50, ema),
  wma: average('Weighted moving average', 'WMA', '#e879f9', 20, more.wma),
  hma: average('Hull moving average', 'HMA', '#0891b2', 20, more.hma),
  vwma: simple('Volume weighted moving average', 'VWMA', 'Moving averages', 'price', '#65a30d', 20, more.vwma),
  rma: average('Smoothed moving average', 'RMA', '#fb923c', 14, more.rma),
  dema: average('Double exponential moving average', 'DEMA', '#34d399', 20, more.dema),
  tema: average('Triple exponential moving average', 'TEMA', '#f472b6', 20, more.tema),

  supertrend: {
    name: 'Supertrend',
    short: 'Supertrend',
    group: 'Trend',
    place: 'price',
    color: UP,
    params: [period(10, 'period', 'ATR period'), factor(3, 'factor', 'Factor')],
    compute(candles, p) {
      const { up, down } = more.supertrend(candles, p.period as number, p.factor as number)
      return { lines: [{ key: 'up', values: up }, { key: 'down', values: down, color: DOWN }] }
    },
  },
  ichimoku: {
    name: 'Ichimoku cloud',
    short: 'Ichimoku',
    group: 'Trend',
    place: 'price',
    color: '#2962ff',
    params: [
      period(9, 'conversion', 'Conversion'),
      period(26, 'base', 'Base'),
      period(52, 'span', 'Span B'),
      period(26, 'shift', 'Shift'),
    ],
    compute(candles, p) {
      const c = more.ichimoku(candles, p.conversion as number, p.base as number, p.span as number, p.shift as number)
      return {
        lines: [
          { key: 'conversion', label: 'conversion', values: c.conversion },
          { key: 'base', label: 'base', values: c.base, color: '#b71c1c' },
          { key: 'spanA', label: 'span A', values: c.spanA, color: UP },
          { key: 'spanB', label: 'span B', values: c.spanB, color: DOWN, fillTo: 'spanA' },
          { key: 'lagging', label: 'lagging', values: c.lagging, color: '#43a047' },
        ],
      }
    },
  },
  psar: {
    name: 'Parabolic SAR',
    short: 'SAR',
    group: 'Trend',
    place: 'price',
    color: '#2196f3',
    params: [factor(0.02, 'step', 'Step', 1), factor(0.2, 'max', 'Maximum', 1)],
    compute: (candles, p) => ({
      lines: [{ key: 'value', values: more.psar(candles, p.step as number, p.max as number), dots: true }],
    }),
  },
  dmi: {
    name: 'ADX / directional movement',
    short: 'ADX DMI',
    group: 'Trend',
    place: 'pane',
    color: '#ff6d00',
    params: [period(14)],
    compute(candles, p) {
      const result = more.dmi(candles, p.period as number)
      return {
        lines: [
          { key: 'adx', values: result.adx },
          { key: 'plus', values: result.plus, color: UP },
          { key: 'minus', values: result.minus, color: DOWN },
        ],
        guides: [25],
      }
    },
  },
  aroon: {
    name: 'Aroon',
    short: 'Aroon',
    group: 'Trend',
    place: 'pane',
    color: '#fb8c00',
    params: [period(14)],
    compute(candles, p) {
      const { up, down } = more.aroon(candles, p.period as number)
      return percent([{ key: 'up', values: up }, { key: 'down', values: down, color: '#2962ff' }], 30, 70)
    },
  },

  rsi: {
    name: 'Relative strength index',
    short: 'RSI',
    group: 'Momentum',
    place: 'pane',
    color: '#a371f7',
    params: [period(14)],
    compute: (candles, p) => percent([{ key: 'value', values: rsi(closes(candles), p.period as number) }], 30, 70),
  },
  stoch: {
    name: 'Stochastic',
    short: 'Stoch',
    group: 'Momentum',
    place: 'pane',
    color: '#2962ff',
    params: [period(14)],
    compute(candles, p) {
      const { k, d } = stochastic(candles, p.period as number)
      return percent([{ key: 'k', values: k }, { key: 'd', values: d, color: SECOND }], 20, 80)
    },
  },
  stochrsi: {
    name: 'Stochastic RSI',
    short: 'Stoch RSI',
    group: 'Momentum',
    place: 'pane',
    color: '#2962ff',
    params: [period(14, 'rsi', 'RSI'), period(14), period(3, 'k', 'K'), period(3, 'd', 'D')],
    compute(candles, p) {
      const { k, d } = more.stochRsi(closes(candles), p.rsi as number, p.period as number, p.k as number, p.d as number)
      return percent([{ key: 'k', values: k }, { key: 'd', values: d, color: SECOND }], 20, 80)
    },
  },
  macd: {
    name: 'MACD',
    short: 'MACD',
    group: 'Momentum',
    place: 'pane',
    color: '#58a6ff',
    params: [period(12, 'fast', 'Fast'), period(26, 'slow', 'Slow'), period(9, 'signal', 'Signal')],
    compute(candles, p) {
      const result = macd(closes(candles), p.fast as number, p.slow as number, p.signal as number)
      return {
        lines: [{ key: 'macd', values: result.macd }, { key: 'signal', values: result.signal, color: '#f0b90b' }],
        histogram: result.histogram,
      }
    },
  },
  cci: {
    ...simple('Commodity channel index', 'CCI', 'Momentum', 'pane', '#26c6da', 20, more.cci),
    compute: (candles, p) => ({ ...single(more.cci(candles, p.period as number)), guides: [-100, 100] }),
  },
  williams: {
    ...simple('Williams %R', 'Williams %R', 'Momentum', 'pane', '#ab47bc', 14, more.williamsR),
    compute: (candles, p) => ({
      ...single(more.williamsR(candles, p.period as number)),
      domain: { min: -100, max: 0 },
      guides: [-80, -20],
    }),
  },
  momentum: simple('Momentum', 'Mom', 'Momentum', 'pane', '#29b6f6', 10, (c, n) => more.momentum(closes(c), n)),
  roc: simple('Rate of change', 'ROC', 'Momentum', 'pane', '#66bb6a', 9, (c, n) => more.roc(closes(c), n)),
  ao: {
    name: 'Awesome oscillator',
    short: 'AO',
    group: 'Momentum',
    place: 'pane',
    color: UP,
    params: [period(5, 'fast', 'Fast'), period(34, 'slow', 'Slow')],
    compute: (candles, p) => ({ lines: [], histogram: more.awesome(candles, p.fast as number, p.slow as number) }),
  },
  trix: simple('TRIX', 'TRIX', 'Momentum', 'pane', '#ec407a', 18, (c, n) => more.trix(closes(c), n)),

  bb: {
    name: 'Bollinger Bands',
    short: 'BB',
    group: 'Volatility',
    place: 'price',
    color: '#45b7a8',
    params: [period(20), factor(2, 'width', 'Deviations')],
    compute(candles, p) {
      const bands = bollinger(closes(candles), p.period as number, p.width as number)
      return band(bands.upper, bands.middle, bands.lower)
    },
  },
  keltner: {
    name: 'Keltner channels',
    short: 'KC',
    group: 'Volatility',
    place: 'price',
    color: '#5c9dff',
    params: [period(20), factor(2, 'factor', 'Factor')],
    compute(candles, p) {
      const bands = more.keltner(candles, p.period as number, p.factor as number)
      return band(bands.upper, bands.middle, bands.lower)
    },
  },
  donchian: {
    name: 'Donchian channels',
    short: 'DC',
    group: 'Volatility',
    place: 'price',
    color: '#ff9800',
    params: [period(20)],
    compute(candles, p) {
      const bands = more.donchian(candles, p.period as number)
      return band(bands.upper, bands.middle, bands.lower)
    },
  },
  atr: simple('Average true range', 'ATR', 'Volatility', 'pane', '#ef6f6c', 14, atr),
  stdev: simple('Standard deviation', 'StDev', 'Volatility', 'pane', '#26a69a', 20, (c, n) => more.stdev(closes(c), n)),

  volume: {
    name: 'Volume',
    short: 'Volume',
    group: 'Volume',
    place: 'volume',
    color: '#787b86',
    params: [],
    compute: (candles) => single(candles.map((candle) => candle.volume)),
  },
  vwap: {
    name: 'Volume weighted average price',
    short: 'VWAP',
    group: 'Volume',
    place: 'price',
    color: '#f06595',
    params: [],
    compute: (candles) => single(vwap(candles)),
  },
  obv: {
    name: 'On-balance volume',
    short: 'OBV',
    group: 'Volume',
    place: 'pane',
    color: '#42a5f5',
    params: [],
    compute: (candles) => single(more.obv(candles)),
  },
  mfi: {
    ...simple('Money flow index', 'MFI', 'Volume', 'pane', '#7e57c2', 14, more.mfi),
    compute: (candles, p) => percent([{ key: 'value', values: more.mfi(candles, p.period as number) }], 20, 80),
  },
  adl: {
    name: 'Accumulation / distribution',
    short: 'A/D',
    group: 'Volume',
    place: 'pane',
    color: '#8d6e63',
    params: [],
    compute: (candles) => single(more.adl(candles)),
  },
  cmf: {
    ...simple('Chaikin money flow', 'CMF', 'Volume', 'pane', '#43a047', 20, more.cmf),
    compute: (candles, p) => ({ ...single(more.cmf(candles, p.period as number)), guides: [0] }),
  },
} satisfies Record<string, IndicatorDefinition>

export type IndicatorType = keyof typeof INDICATORS

export const INDICATOR_TYPES = Object.keys(INDICATORS) as IndicatorType[]

export function definition(type: IndicatorType): IndicatorDefinition {
  return INDICATORS[type]
}

/** One indicator on the chart; the same type may appear several times. */
export interface Indicator {
  id: string
  type: IndicatorType
  params: Record<string, number>
  color: string
}

/** e.g. "EMA 50" or "MACD 12 26 9". */
export function indicatorLabel({ type, params }: Indicator): string {
  const { short, params: fields } = definition(type)
  return [short, ...fields.map((field) => params[field.key] ?? field.value)].join(' ')
}

/** Searches names, short names and groups. */
export function searchIndicators(query: string): IndicatorType[] {
  const wanted = query.trim().toLowerCase()
  return INDICATOR_TYPES.filter((type) => {
    const { name, short, group } = definition(type)
    return `${type} ${name} ${short} ${group}`.toLowerCase().includes(wanted)
  })
}

/** The series to draw for the indicators on a chart. */
export function buildIndicators(
  candles: readonly Candle[],
  indicators: readonly Indicator[],
): { overlays: OverlaySeries[]; studies: StudyPane[] } {
  const overlays: OverlaySeries[] = []
  const studies: StudyPane[] = []
  if (candles.length === 0) return { overlays, studies }

  for (const indicator of indicators) {
    const { place, compute } = definition(indicator.type)
    const output = compute(candles, indicator.params)
    const label = indicatorLabel(indicator)
    const color = (line: IndicatorLine) => line.color ?? indicator.color
    // Bars keep their rising and falling colours until another one is picked.
    const tint = indicator.color === definition(indicator.type).color ? {} : { tint: indicator.color }

    if (place === 'price') {
      for (const line of output.lines) {
        const against = output.lines.find((other) => other.key === line.fillTo)
        overlays.push({
          id: `${indicator.id}-${line.key}`,
          label: line.label ? `${label} ${line.label}` : label,
          color: color(line),
          values: line.values,
          group: { id: indicator.id, label },
          ...(line.dots ? { dots: true } : {}),
          ...(against ? { fill: against.values } : {}),
        })
      }
      continue
    }

    const [first, second, ...rest] = output.lines
    studies.push({
      id: indicator.id,
      label,
      color: first ? color(first) : indicator.color,
      values: first?.values ?? candles.map(() => null),
      ...(second ? { signal: second.values, signalColor: color(second) } : {}),
      ...(rest.length > 0 ? { extra: rest.map((line) => ({ values: line.values, color: color(line) })) } : {}),
      ...(output.histogram ? { histogram: output.histogram } : {}),
      ...(output.domain ? { domain: output.domain } : {}),
      ...(output.guides ? { guides: output.guides } : {}),
      ...(place === 'volume' ? { bars: true, onPrice: true } : {}),
      ...tint,
    })
  }
  return { overlays, studies }
}

/** The overlay lines gathered by indicator, in the order they were added. */
export function legendRows(overlays: readonly OverlaySeries[]): { id: string; label: string; lines: OverlaySeries[] }[] {
  const rows = new Map<string, { id: string; label: string; lines: OverlaySeries[] }>()
  for (const overlay of overlays) {
    const { id, label } = overlay.group ?? overlay
    const row = rows.get(id) ?? { id, label, lines: [] }
    row.lines.push(overlay)
    rows.set(id, row)
  }
  return [...rows.values()]
}
