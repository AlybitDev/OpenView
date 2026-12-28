import { describe, expect, it } from 'vitest'
import { newDrawing, TOOLS } from './registry'
import { clipLine, indexToTime, timeToIndex } from './geometry'
import { toolEnv } from './render'
import type { Candle } from '../types'
import type { DrawingKind, Shape } from './types'

const candles: Candle[] = Array.from({ length: 100 }, (_, i) => ({
  time: 1_000_000 + i * 60_000,
  open: 100 + (i % 7),
  high: 110 + (i % 5),
  low: 90 - (i % 3),
  close: 101 + (i % 4),
  volume: 10 + i,
}))

const plot = { x: 0, y: 0, width: 800, height: 400 }
const env = toolEnv({ plot, extent: { min: 50, max: 150 }, from: 0, to: 100, candles, formatPrice: String })

const coordinates = (shape: Shape): number[] => {
  const points = shape.type === 'line' || shape.type === 'image' ? [shape.a, shape.b] : shape.type === 'path' ? shape.points : [shape.at]
  return points.flatMap((p) => [p.x, p.y])
}

describe.each(Object.keys(TOOLS) as DrawingKind[])('%s', (kind) => {
  const tool = TOOLS[kind]
  const count = typeof tool.points === 'number' ? tool.points : 4
  const clicked = Array.from({ length: count }, (_, i) => {
    const index = 10 + i * 9
    const price = 100 + (i % 2 ? 15 : -10) + i
    return { index, price, x: env.x(index), y: env.y(price) }
  })
  const handles = tool.complete
    ? tool.complete(clicked, env).map((p) => ({ ...p, x: env.x(p.index), y: env.y(p.price) }))
    : clicked
  const drawing = newDrawing(kind, handles.map((h) => ({ time: indexToTime(h.index, candles), price: h.price })), 'x')

  it('draws finite shapes once placed', () => {
    const shapes = tool.shapes(handles, env, drawing)
    expect(shapes.length).toBeGreaterThan(0)
    expect(shapes.flatMap(coordinates).every(Number.isFinite)).toBe(true)
  })

  it('survives a half-placed or zero-size preview', () => {
    for (let n = 1; n <= handles.length; n += 1) {
      const same = Array.from({ length: n }, () => handles[0] ?? { index: 0, price: 1, x: 0, y: 0 })
      expect(tool.shapes(same, env, drawing).flatMap(coordinates).every(Number.isFinite)).toBe(true)
    }
  })
})

describe('time anchoring', () => {
  it('round-trips indices inside and beyond the series', () => {
    for (const index of [-5, 0, 12.5, 99, 130]) {
      expect(timeToIndex(indexToTime(index, candles), candles)).toBeCloseTo(index)
    }
  })

  it('lands on the matching bar of another timeframe', () => {
    const fiveMinute = candles.filter((_, i) => i % 5 === 0)
    expect(timeToIndex(candles[50]?.time ?? 0, fiveMinute)).toBeCloseTo(10)
  })
})

describe('clipLine', () => {
  it('extends a ray to the plot edge only forwards', () => {
    expect(clipLine({ x: 400, y: 200 }, { x: 500, y: 200 }, 0, Infinity, plot)).toEqual([
      { x: 400, y: 200 },
      { x: 800, y: 200 },
    ])
  })

  it('returns nothing for a segment outside the plot', () => {
    expect(clipLine({ x: -50, y: -50 }, { x: -10, y: -10 }, 0, 1, plot)).toBeNull()
  })
})

describe('long position', () => {
  it('defaults to two units of reward for one of risk', () => {
    const [entry, target, stop] = TOOLS['long-position'].complete?.(
      [{ index: 50, price: 100, x: env.x(50), y: env.y(100) }],
      env,
    ) ?? []
    expect(((target?.price ?? 0) - (entry?.price ?? 0)) / ((entry?.price ?? 0) - (stop?.price ?? 0))).toBeCloseTo(2)
  })
})

describe('ranges outside the loaded candles', () => {
  const at = (index: number) => ({ index, price: 100, x: env.x(index), y: env.y(100) })
  const profile = (from: number, to: number) => {
    const handles = [at(from), at(to)]
    return TOOLS['fixed-volume-profile'].shapes(handles, env, newDrawing('fixed-volume-profile', [], 'x'))
  }

  it('draws no volume when the whole range is before the series', () => {
    // Only the two edge lines remain.
    expect(profile(-10, -5)).toHaveLength(2)
  })

  it('profiles the part of a range that overlaps the series', () => {
    expect(profile(-10, 5).length).toBeGreaterThan(2)
  })

  it('bounds a ghost feed spanning far more bars than are visible', () => {
    const handles = [at(-500_000), at(500_000)]
    const shapes = TOOLS['ghost-feed'].shapes(handles, env, newDrawing('ghost-feed', [], 'x'))
    expect(shapes.length).toBeGreaterThan(0)
    expect(shapes.length).toBeLessThanOrEqual(2 * (plot.width + 1))
  })
})
