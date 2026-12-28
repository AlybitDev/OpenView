import { describe, expect, it } from 'vitest'
import { newDrawing, TOOLS } from '../registry'
import type { Handle, ToolEnv } from '../types'

const env = { plot: { x: 0, y: 0, width: 400, height: 300 }, candles: [], formatPrice: String } as unknown as ToolEnv
const handle = (x: number, y: number): Handle => ({ x, y, index: x, price: 300 - y })

/** Where the reading of a price range from `a` to `b` is written. */
function badgeY(a: number, b: number): number | undefined {
  const drawing = newDrawing('price-range', [{ time: 0, price: 0 }, { time: 1, price: 1 }], 'r')
  const text = TOOLS['price-range'].shapes([handle(10, a), handle(90, b)], env, drawing).find((shape) => shape.type === 'text')
  return text?.type === 'text' ? text.at.y : undefined
}

describe('range reading', () => {
  it('sits beyond the end point and never leaves the plot', () => {
    expect(badgeY(200, 100)).toBe(84)
    expect(badgeY(100, 200)).toBe(216)
    expect(badgeY(200, 4)).toBe(10)
    expect(badgeY(100, 298)).toBe(290)
  })
})
