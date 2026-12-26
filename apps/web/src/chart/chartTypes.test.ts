import { describe, expect, it } from 'vitest'
import { heikinAshi, isChartType } from './chartTypes'
import { drawSeries } from './series'

const bar = (open: number, high: number, low: number, close: number, time = 0) => ({
  time,
  open,
  high,
  low,
  close,
  volume: 1,
})

describe('heikinAshi', () => {
  it('seeds from the first bar, then follows the previous smoothed body', () => {
    const [first, second] = heikinAshi([bar(10, 14, 8, 12), bar(20, 26, 18, 24, 1)])
    expect(first).toMatchObject({ open: 11, close: 11, high: 14, low: 8 })
    expect(second).toMatchObject({ open: 11, close: 22, high: 26, low: 11 })
  })
})

describe('isChartType', () => {
  it('accepts only the known styles', () => {
    expect(isChartType('hlc-area')).toBe(true)
    expect(isChartType('renko')).toBe(false)
    expect(isChartType(null)).toBe(false)
  })
})

/** Counts canvas calls; nothing is rasterised. */
function recorder() {
  const calls: Record<string, number> = {}
  const gradient = { addColorStop: () => {} }
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, name: string) =>
      name in target
        ? target[name]
        : () => {
            calls[name] = (calls[name] ?? 0) + 1
            return gradient
          },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, calls }
}

describe('drawSeries', () => {
  const candles = Array.from({ length: 100 }, (_, i) => bar(10, 12, 9, 11, i))
  const input = {
    plot: { x: 0, y: 0, width: 400, height: 200 },
    candles,
    from: 40,
    to: 50,
    extent: { min: 0, max: 20 },
    up: 'green',
    down: 'red',
    line: 'blue',
    background: 'black',
  }

  it('paints the bars in view plus one on each side', () => {
    const { ctx, calls } = recorder()
    drawSeries(ctx, 'high-low', input)
    expect(calls.fillRect).toBe(12)
  })

  it('draws line styles as a single path', () => {
    const { ctx, calls } = recorder()
    drawSeries(ctx, 'line', input)
    expect(calls.fillRect).toBeUndefined()
    expect(calls.stroke).toBe(1)
    expect(calls.lineTo).toBe(11)
  })

  it('draws nothing for a window past the data', () => {
    const { ctx, calls } = recorder()
    drawSeries(ctx, 'candles', { ...input, from: 200, to: 210 })
    expect(calls).toEqual({})
  })
})
