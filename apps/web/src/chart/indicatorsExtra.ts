/** Further indicators, written from their public definitions. Aligned 1:1 with the input. */
import { atr, ema, rsi, sma, type Series } from './indicators'
import type { Candle } from './types'

interface Bands {
  upper: Series
  middle: Series
  lower: Series
}

interface Cloud {
  conversion: Series
  base: Series
  spanA: Series
  spanB: Series
  lagging: Series
}

const blank = (length: number): Series => Array.from({ length }, () => null)

/** Runs `calculate` over the part of a series that has values, keeping alignment. */
function overDefined(series: Series, calculate: (values: number[]) => Series): Series {
  const first = series.findIndex((value) => value !== null)
  if (first < 0) return blank(series.length)
  const values = series.slice(first).map((value) => value ?? 0)
  return [...blank(first), ...calculate(values)]
}

function combine(a: Series, b: Series, join: (x: number, y: number) => number): Series {
  return a.map((x, i) => {
    const y = b[i]
    return x === null || y === null || y === undefined ? null : join(x, y)
  })
}

/**
 * For each bar, where the extreme of the last `period` bars sits (the latest of
 * equals). A queue of candidates keeps this linear however long the window is.
 */
function extremeAt(values: readonly number[], period: number, beats: (a: number, b: number) => boolean): number[] {
  const queue: number[] = []
  let head = 0
  return values.map((value, i) => {
    while (queue.length > head && !beats(values[queue.at(-1) as number] as number, value)) queue.pop()
    queue.push(i)
    if ((queue[head] as number) <= i - period) head += 1
    return queue[head] as number
  })
}

const above = (a: number, b: number) => a > b
const below = (a: number, b: number) => a < b

/** Highest high and lowest low of each full window. */
function channel(candles: readonly Candle[], period: number): { high: Series; low: Series } {
  const highs = candles.map((c) => c.high)
  const lows = candles.map((c) => c.low)
  const pick = (values: number[], beats: (a: number, b: number) => boolean): Series =>
    extremeAt(values, period, beats).map((at, i) => (i < period - 1 ? null : (values[at] as number)))
  return { high: pick(highs, above), low: pick(lows, below) }
}

const typical = (c: Candle) => (c.high + c.low + c.close) / 3

/** Weighted moving average: the newest value weighs `period`, the oldest 1. */
export function wma(values: readonly number[], period: number): Series {
  const weight = (period * (period + 1)) / 2
  return values.map((_, index) => {
    if (index < period - 1) return null
    let sum = 0
    for (let i = 0; i < period; i += 1) sum += (values[index - i] ?? 0) * (period - i)
    return sum / weight
  })
}

/** Hull moving average. */
export function hma(values: readonly number[], period: number): Series {
  const fast = wma(values, Math.max(1, Math.floor(period / 2)))
  const slow = wma(values, period)
  const raw = combine(fast, slow, (f, s) => 2 * f - s)
  return overDefined(raw, (defined) => wma(defined, Math.max(1, Math.round(Math.sqrt(period)))))
}

export function vwma(candles: readonly Candle[], period: number): Series {
  return candles.map((_, index) => {
    if (index < period - 1) return null
    let traded = 0
    let volume = 0
    for (let i = index - period + 1; i <= index; i += 1) {
      traded += (candles[i]?.close ?? 0) * (candles[i]?.volume ?? 0)
      volume += candles[i]?.volume ?? 0
    }
    return volume > 0 ? traded / volume : null
  })
}

/** Wilder's moving average, seeded with the simple mean. */
export function rma(values: readonly number[], period: number): Series {
  let average = 0
  return values.map((value, index) => {
    if (index < period) {
      average += value / period
      return index === period - 1 ? average : null
    }
    average = (average * (period - 1) + value) / period
    return average
  })
}

const emaOf = (series: Series, period: number) => overDefined(series, (values) => ema(values, period))

export function dema(values: readonly number[], period: number): Series {
  const first = ema(values, period)
  return combine(first, emaOf(first, period), (a, b) => 2 * a - b)
}

export function tema(values: readonly number[], period: number): Series {
  const first = ema(values, period)
  const second = emaOf(first, period)
  const third = emaOf(second, period)
  return combine(combine(first, second, (a, b) => 3 * (a - b)), third, (a, b) => a + b)
}

/** An ATR band that trails price and flips sides when a close crosses it. */
export function supertrend(candles: readonly Candle[], period: number, factor: number): { up: Series; down: Series } {
  const ranges = atr(candles, period)
  const up = blank(candles.length)
  const down = blank(candles.length)
  let upper = Infinity
  let lower = -Infinity
  let rising = true
  candles.forEach((candle, index) => {
    const range = ranges[index]
    if (range === null || range === undefined) return
    const middle = (candle.high + candle.low) / 2
    const previous = candles[index - 1]?.close ?? candle.close
    const basicUpper = middle + factor * range
    const basicLower = middle - factor * range
    // A band only moves towards price, until price has closed beyond it.
    upper = basicUpper < upper || previous > upper ? basicUpper : upper
    lower = basicLower > lower || previous < lower ? basicLower : lower
    if (rising && candle.close < lower) rising = false
    else if (!rising && candle.close > upper) rising = true
    if (rising) up[index] = lower
    else down[index] = upper
  })
  return { up, down }
}

/** The span lines run `shift` bars past the last candle, the lagging line stops short. */
export function ichimoku(candles: readonly Candle[], conversion: number, base: number, span: number, shift: number): Cloud {
  const middle = (period: number): Series => {
    const { high, low } = channel(candles, period)
    return combine(high, low, (h, l) => (h + l) / 2)
  }
  const conversionLine = middle(conversion)
  const baseLine = middle(base)
  return {
    conversion: conversionLine,
    base: baseLine,
    spanA: [...blank(shift), ...combine(conversionLine, baseLine, (a, b) => (a + b) / 2)],
    spanB: [...blank(shift), ...middle(span)],
    lagging: candles.map((_, i) => candles[i + shift]?.close ?? null),
  }
}

/** Parabolic stop-and-reverse. */
export function psar(candles: readonly Candle[], step: number, max: number): Series {
  const out = blank(candles.length)
  const [first, second] = candles
  if (!first || !second) return out
  let rising = second.close >= first.close
  let stop = rising ? first.low : first.high
  let extreme = rising ? first.high : first.low
  const start = Math.min(step, max)
  let factor = start
  for (let i = 1; i < candles.length; i += 1) {
    const candle = candles[i] as Candle
    const before = candles[i - 1] as Candle
    const earlier = candles[i - 2] ?? before
    stop += factor * (extreme - stop)
    // The stop may not sit inside the two previous bars.
    stop = rising ? Math.min(stop, before.low, earlier.low) : Math.max(stop, before.high, earlier.high)
    if (rising ? candle.low < stop : candle.high > stop) {
      rising = !rising
      stop = extreme
      extreme = rising ? candle.high : candle.low
      factor = start
    } else if (rising ? candle.high > extreme : candle.low < extreme) {
      extreme = rising ? candle.high : candle.low
      factor = Math.min(max, factor + step)
    }
    out[i] = stop
  }
  return out
}

/** Directional movement: +DI, −DI and their trend strength, ADX. */
export function dmi(candles: readonly Candle[], period: number): { plus: Series; minus: Series; adx: Series } {
  const bars = candles.slice(1)
  const moves = bars.map((candle, i) => {
    const before = candles[i] as Candle
    const up = candle.high - before.high
    const down = before.low - candle.low
    return {
      plus: up > down && up > 0 ? up : 0,
      minus: down > up && down > 0 ? down : 0,
      range: Math.max(candle.high - candle.low, Math.abs(candle.high - before.close), Math.abs(candle.low - before.close)),
    }
  })
  const range = rma(moves.map((m) => m.range), period)
  const share = (values: number[]) => combine(rma(values, period), range, (v, r) => (r === 0 ? 0 : (100 * v) / r))
  const plus = share(moves.map((m) => m.plus))
  const minus = share(moves.map((m) => m.minus))
  const dx = combine(plus, minus, (p, m) => (p + m === 0 ? 0 : (100 * Math.abs(p - m)) / (p + m)))
  const adx = overDefined(dx, (values) => rma(values, period))
  const lead = (series: Series): Series => (candles.length === 0 ? [] : [null, ...series])
  return { plus: lead(plus), minus: lead(minus), adx: lead(adx) }
}

/** How recently the highest high and lowest low happened, 0..100. */
export function aroon(candles: readonly Candle[], period: number): { up: Series; down: Series } {
  const since = (values: number[], beats: (a: number, b: number) => boolean): Series =>
    extremeAt(values, period + 1, beats).map((at, i) => (i < period ? null : (100 * (period - (i - at))) / period))
  return {
    up: since(candles.map((c) => c.high), above),
    down: since(candles.map((c) => c.low), below),
  }
}

export function stochRsi(values: readonly number[], rsiPeriod: number, period: number, kSmooth: number, dSmooth: number): { k: Series; d: Series } {
  const strength = rsi(values, rsiPeriod)
  const raw = overDefined(strength, (defined) =>
    defined.map((value, i) => {
      if (i < period - 1) return null
      const window = defined.slice(i - period + 1, i + 1)
      const low = Math.min(...window)
      const high = Math.max(...window)
      return high === low ? 50 : (100 * (value - low)) / (high - low)
    }),
  )
  const k = overDefined(raw, (defined) => sma(defined, kSmooth))
  return { k, d: overDefined(k, (defined) => sma(defined, dSmooth)) }
}

export function cci(candles: readonly Candle[], period: number): Series {
  const prices = candles.map(typical)
  return sma(prices, period).map((mean, i) => {
    if (mean === null) return null
    let deviation = 0
    for (let j = i - period + 1; j <= i; j += 1) deviation += Math.abs((prices[j] ?? 0) - mean) / period
    // A flat window leaves rounding residue rather than an exact zero.
    return deviation <= Math.abs(mean) * 1e-10 ? 0 : ((prices[i] ?? 0) - mean) / (0.015 * deviation)
  })
}

export function williamsR(candles: readonly Candle[], period: number): Series {
  const { high, low } = channel(candles, period)
  return candles.map((candle, i) => {
    const top = high[i] ?? null
    const bottom = low[i] ?? null
    if (top === null || bottom === null) return null
    return top === bottom ? -50 : (-100 * (top - candle.close)) / (top - bottom)
  })
}

export function momentum(values: readonly number[], period: number): Series {
  return values.map((value, i) => (i < period ? null : value - (values[i - period] ?? 0)))
}

/** Rate of change, in percent. */
export function roc(values: readonly number[], period: number): Series {
  return values.map((value, i) => {
    const before = values[i - period]
    return before === undefined || before === 0 ? null : 100 * (value / before - 1)
  })
}

export function awesome(candles: readonly Candle[], fast: number, slow: number): Series {
  const middles = candles.map((c) => (c.high + c.low) / 2)
  return combine(sma(middles, fast), sma(middles, slow), (a, b) => a - b)
}

/** One-bar change of a triple-smoothed log price, in basis points. */
export function trix(values: readonly number[], period: number): Series {
  const logs = values.map((value) => Math.log(value))
  const third = emaOf(emaOf(ema(logs, period), period), period)
  return third.map((value, i) => {
    const before = third[i - 1]
    return value === null || before === null || before === undefined ? null : 10_000 * (value - before)
  })
}

export function keltner(candles: readonly Candle[], period: number, factor: number): Bands {
  const middle = ema(candles.map((c) => c.close), period)
  const range = atr(candles, 10)
  return {
    upper: combine(middle, range, (m, r) => m + factor * r),
    middle,
    lower: combine(middle, range, (m, r) => m - factor * r),
  }
}

export function donchian(candles: readonly Candle[], period: number): Bands {
  const { high: upper, low: lower } = channel(candles, period)
  return { upper, middle: combine(upper, lower, (u, l) => (u + l) / 2), lower }
}

/** Population standard deviation over the window. */
export function stdev(values: readonly number[], period: number): Series {
  return sma(values, period).map((mean, i) => {
    if (mean === null) return null
    let squares = 0
    for (let j = i - period + 1; j <= i; j += 1) squares += ((values[j] ?? 0) - mean) ** 2
    return Math.sqrt(squares / period)
  })
}

/** On-balance volume: volume added on up closes, subtracted on down closes. */
export function obv(candles: readonly Candle[]): Series {
  let total = 0
  return candles.map((candle, i) => {
    const before = candles[i - 1]?.close ?? candle.close
    total += Math.sign(candle.close - before) * candle.volume
    return total
  })
}

export function mfi(candles: readonly Candle[], period: number): Series {
  const prices = candles.map(typical)
  return candles.map((_, index) => {
    if (index < period) return null
    let gained = 0
    let lost = 0
    for (let i = index - period + 1; i <= index; i += 1) {
      const flow = (prices[i] ?? 0) * (candles[i]?.volume ?? 0)
      if ((prices[i] ?? 0) > (prices[i - 1] ?? 0)) gained += flow
      else if ((prices[i] ?? 0) < (prices[i - 1] ?? 0)) lost += flow
    }
    if (lost === 0) return gained === 0 ? 50 : 100
    return 100 - 100 / (1 + gained / lost)
  })
}

/** Volume weighted by where the close sits in its bar. */
function moneyFlow({ high, low, close, volume }: Candle): number {
  return high === low ? 0 : ((close - low - (high - close)) / (high - low)) * volume
}

/** Accumulation/distribution line. */
export function adl(candles: readonly Candle[]): Series {
  let total = 0
  return candles.map((candle) => (total += moneyFlow(candle)))
}

/** Chaikin money flow. */
export function cmf(candles: readonly Candle[], period: number): Series {
  return candles.map((_, index) => {
    if (index < period - 1) return null
    let flow = 0
    let volume = 0
    for (let i = index - period + 1; i <= index; i += 1) {
      flow += moneyFlow(candles[i] as Candle)
      volume += candles[i]?.volume ?? 0
    }
    return volume > 0 ? flow / volume : null
  })
}
