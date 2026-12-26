import type { Candle } from './types'

export const CHART_TYPES = [
  { id: 'candles', label: 'Candles' },
  { id: 'hollow', label: 'Hollow candles' },
  { id: 'bars', label: 'Bars' },
  { id: 'heikin-ashi', label: 'Heikin Ashi' },
  { id: 'line', label: 'Line' },
  { id: 'line-markers', label: 'Line with markers' },
  { id: 'step', label: 'Step line' },
  { id: 'area', label: 'Area' },
  { id: 'hlc-area', label: 'HLC area' },
  { id: 'baseline', label: 'Baseline' },
  { id: 'columns', label: 'Columns' },
  { id: 'high-low', label: 'High-low' },
] as const

export type ChartType = (typeof CHART_TYPES)[number]['id']

export function isChartType(value: unknown): value is ChartType {
  return CHART_TYPES.some((type) => type.id === value)
}

/**
 * Smoothed candles: each close is the bar's average price and each open the
 * middle of the previous smoothed body.
 */
export function heikinAshi(candles: readonly Candle[]): Candle[] {
  const out: Candle[] = []
  for (const candle of candles) {
    const close = (candle.open + candle.high + candle.low + candle.close) / 4
    const previous = out[out.length - 1]
    const open = previous ? (previous.open + previous.close) / 2 : (candle.open + candle.close) / 2
    out.push({
      time: candle.time,
      volume: candle.volume,
      open,
      close,
      high: Math.max(candle.high, open, close),
      low: Math.min(candle.low, open, close),
    })
  }
  return out
}
