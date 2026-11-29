/** Indicators are pure functions over closes, aligned 1:1 with the input. */
export type Series = (number | null)[]

/** Simple moving average; `null` until the window is full. */
export function sma(values: readonly number[], period: number): Series {
  if (!Number.isInteger(period) || period < 1) return values.map(() => null)

  const out: Series = []
  let sum = 0
  for (let index = 0; index < values.length; index += 1) {
    sum += values[index] ?? 0
    if (index >= period) sum -= values[index - period] ?? 0
    out.push(index >= period - 1 ? sum / period : null)
  }
  return out
}

/**
 * Exponential moving average, seeded with the SMA of the first `period` values
 * (the convention most charting platforms use, so numbers match expectations).
 */
export function ema(values: readonly number[], period: number): Series {
  if (!Number.isInteger(period) || period < 1) return values.map(() => null)

  const multiplier = 2 / (period + 1)
  const out: Series = []
  let previous: number | null = null

  for (let index = 0; index < values.length; index += 1) {
    const value = values[index] ?? 0
    if (index < period - 1) {
      out.push(null)
      continue
    }

    if (previous === null) {
      let seed = 0
      for (let i = 0; i < period; i += 1) seed += values[i] ?? 0
      previous = seed / period
    } else {
      previous = value * multiplier + previous * (1 - multiplier)
    }
    out.push(previous)
  }

  return out
}

/**
 * Value at one bar index. Hovering a candle must show that bar's indicator
 * value, not the newest one; `null` covers warm-up and out-of-range indices.
 */
export function valueAt(values: readonly (number | null)[], index: number): number | null {
  const value = values[index]
  return value === undefined ? null : value
}

/** Last defined value of a series, for legends. */
export function lastValue(values: readonly (number | null)[]): number | null {
  for (let index = values.length - 1; index >= 0; index -= 1) {
    const value = values[index]
    if (value !== null && value !== undefined) return value
  }
  return null
}
