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

/**
 * Relative Strength Index using Wilder's smoothing. The first value lands
 * after `period` changes, like other charting platforms.
 */
export function rsi(values: readonly number[], period = 14): Series {
  if (!Number.isInteger(period) || period < 1) return values.map(() => null)

  const out: Series = values.map(() => null)
  if (values.length <= period) return out

  let gains = 0
  let losses = 0
  for (let index = 1; index <= period; index += 1) {
    const change = (values[index] ?? 0) - (values[index - 1] ?? 0)
    if (change >= 0) gains += change
    else losses -= change
  }

  let averageGain = gains / period
  let averageLoss = losses / period
  out[period] = rsiValue(averageGain, averageLoss)

  for (let index = period + 1; index < values.length; index += 1) {
    const change = (values[index] ?? 0) - (values[index - 1] ?? 0)
    const gain = change > 0 ? change : 0
    const loss = change < 0 ? -change : 0
    averageGain = (averageGain * (period - 1) + gain) / period
    averageLoss = (averageLoss * (period - 1) + loss) / period
    out[index] = rsiValue(averageGain, averageLoss)
  }

  return out
}

function rsiValue(averageGain: number, averageLoss: number): number {
  if (averageGain === 0 && averageLoss === 0) return 50
  if (averageLoss === 0) return 100
  if (averageGain === 0) return 0
  return 100 - 100 / (1 + averageGain / averageLoss)
}

export interface MacdSeries {
  /** Fast EMA minus slow EMA. */
  macd: Series
  /** EMA of the MACD line. */
  signal: Series
  /** MACD minus signal, drawn as bars around zero. */
  histogram: Series
}

/** MACD with the conventional 12 / 26 / 9 defaults. */
export function macd(values: readonly number[], fast = 12, slow = 26, signalPeriod = 9): MacdSeries {
  const fastLine = ema(values, fast)
  const slowLine = ema(values, slow)
  const line: Series = values.map((_, index) => {
    const fastValue = fastLine[index]
    const slowValue = slowLine[index]
    return fastValue === null || slowValue === null || fastValue === undefined || slowValue === undefined
      ? null
      : fastValue - slowValue
  })

  // The signal EMA only sees defined MACD values, then maps back to the full
  // series so every pane array stays aligned with the candles.
  const first = line.findIndex((value) => value !== null)
  const defined = first < 0 ? [] : line.slice(first).filter((value): value is number => value !== null)
  const averaged = ema(defined, signalPeriod)
  const signal: Series = line.map(() => null)
  for (let index = 0; index < averaged.length; index += 1) {
    const value = averaged[index]
    if (first >= 0 && value !== undefined) signal[first + index] = value
  }

  const histogram: Series = line.map((value, index) => {
    const signalValue = signal[index]
    return value === null || signalValue === null || signalValue === undefined
      ? null
      : value - signalValue
  })

  return { macd: line, signal, histogram }
}
