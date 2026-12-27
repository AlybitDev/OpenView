import type { Candle } from '@openview/shared'

export interface PriceLevel {
  price: number
  kind: 'support' | 'resistance'
  /** How many swing points formed the level. */
  touches: number
  /** ms since the epoch of the latest swing at this level. */
  lastTouch: number
}

/** Bars on each side that a swing high or low must beat. */
const SWING = 5

/**
 * Support and resistance from swing points: highs and lows that stand out from
 * their neighbours, merged when they sit within half an average bar range.
 * Ranked by touches, then recency; the side is relative to the last close.
 */
export function findLevels(candles: readonly Candle[], max = 6): PriceLevel[] {
  const last = candles.at(-1)
  if (!last) return []
  const tolerance = candles.reduce((sum, c) => sum + (c.high - c.low), 0) / candles.length / 2

  const swings: { price: number; time: number }[] = []
  for (let i = SWING; i < candles.length - SWING; i += 1) {
    const candle = candles[i]
    if (!candle) continue
    const around = candles.slice(i - SWING, i + SWING + 1)
    if (around.every((c) => c.high <= candle.high)) swings.push({ price: candle.high, time: candle.time })
    if (around.every((c) => c.low >= candle.low)) swings.push({ price: candle.low, time: candle.time })
  }
  swings.sort((a, b) => a.price - b.price)

  const clusters: { total: number; touches: number; lastTouch: number }[] = []
  for (const swing of swings) {
    const current = clusters.at(-1)
    if (current && swing.price - current.total / current.touches <= tolerance) {
      current.total += swing.price
      current.touches += 1
      current.lastTouch = Math.max(current.lastTouch, swing.time)
    } else {
      clusters.push({ total: swing.price, touches: 1, lastTouch: swing.time })
    }
  }

  return clusters
    .sort((a, b) => b.touches - a.touches || b.lastTouch - a.lastTouch)
    .slice(0, max)
    .map(({ total, touches, lastTouch }): PriceLevel => {
      const price = Number((total / touches).toPrecision(8))
      return { price, kind: price < last.close ? 'support' : 'resistance', touches, lastTouch }
    })
    .sort((a, b) => b.price - a.price)
}
