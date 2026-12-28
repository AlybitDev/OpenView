import type { PriceExtent } from './scales'

/** A lower pane under the candles: an oscillator or a volume sub-chart. */
export interface StudyPane {
  id: string
  label: string
  color: string
  /** Primary line values, one per candle. */
  values: readonly (number | null)[]
  /** Optional second line (a MACD signal). */
  signal?: readonly (number | null)[]
  signalColor?: string
  /** Any further lines (+DI and −DI beside ADX). */
  extra?: readonly { values: readonly (number | null)[]; color: string }[]
  /** Drawn over the price instead of in a pane of its own (volume). */
  onPrice?: boolean
  /** One colour for all bars, in place of rising and falling ones. */
  tint?: string
  /** Optional bars around zero (a MACD histogram). */
  histogram?: readonly (number | null)[]
  /** Fixed scale (RSI 0..100); omitted for auto-fit. */
  domain?: PriceExtent
  /** Horizontal reference levels, e.g. RSI 30/70. */
  guides?: readonly number[]
  /** Draw bars from the pane baseline instead of a line (volume). */
  bars?: boolean
}

/** Studies that need a pane of their own; volume is drawn over the price. */
export function paneStudies(studies: readonly StudyPane[]): readonly StudyPane[] {
  return studies.filter((study) => !study.onPrice)
}

/**
 * Vertical range for a study pane over the visible window. Auto-fit panes pad
 * the extremes; histogram panes always include zero so the bars share a
 * baseline, and an empty window falls back to the unit range.
 */
export function studyExtent(study: StudyPane, from: number, to: number): PriceExtent {
  if (study.domain) return study.domain

  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  const include = (series: readonly (number | null)[] | undefined) => {
    if (!series) return
    for (let index = Math.max(0, from); index < to && index < series.length; index += 1) {
      const value = series[index]
      if (value === null || value === undefined) continue
      if (value < min) min = value
      if (value > max) max = value
    }
  }

  include(study.values)
  include(study.signal)
  for (const line of study.extra ?? []) include(line.values)
  include(study.histogram)
  if (study.histogram || study.bars) {
    min = Math.min(min, 0)
    max = Math.max(max, 0)
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 }
  if (min === max) {
    const pad = min === 0 ? 1 : Math.abs(min) * 0.1
    return { min: min - pad, max: max + pad }
  }

  const pad = (max - min) * 0.1
  const baseline = study.histogram !== undefined || study.bars === true
  return {
    min: baseline && min >= 0 ? 0 : min - pad,
    max: baseline && max <= 0 ? 0 : max + pad,
  }
}
