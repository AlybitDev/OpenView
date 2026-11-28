import type { Candle } from './types'

export interface GenerateOptions {
  count?: number
  seed?: number
  /** Interval length in milliseconds. */
  interval?: number
  /** End timestamp in ms; the series is generated backwards from here. */
  endTime?: number
  startPrice?: number
  /** Per-bar volatility, as a fraction of price. */
  volatility?: number
}

/**
 * Deterministic sample series (seeded LCG + random walk). Used by the demo until a
 * real data provider lands; identical seeds must always produce identical candles.
 */
export function generateCandles(options: GenerateOptions = {}): Candle[] {
  const {
    count = 320,
    seed = 42,
    interval = 15 * 60 * 1000,
    endTime = Date.UTC(2026, 10, 28, 16, 0, 0),
    startPrice = 128.4,
    volatility = 0.004,
  } = options

  let state = seed >>> 0
  const random = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }

  const candles: Candle[] = []
  let price = startPrice
  const firstTime = endTime - (count - 1) * interval

  for (let i = 0; i < count; i += 1) {
    const open = price
    // Two uniforms approximate a bell-shaped move better than one.
    const drift = (random() + random() - 1) * volatility * open
    const close = Math.max(0.01, open + drift)
    const wickUp = random() * volatility * open * 0.8
    const wickDown = random() * volatility * open * 0.8

    candles.push({
      time: firstTime + i * interval,
      open: round2(open),
      high: round2(Math.max(open, close) + wickUp),
      low: round2(Math.max(0.01, Math.min(open, close) - wickDown)),
      close: round2(close),
      volume: Math.round(900 + random() * 4200),
    })

    price = close
  }

  return candles
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}
