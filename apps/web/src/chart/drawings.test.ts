import { describe, expect, it } from 'vitest'
import {
  createDrawing,
  drawingToScreen,
  hitTest,
  hitTestAnchor,
  moveAnchor,
  removeDrawing,
  screenToDrawing,
  translateDrawing,
  type Drawing,
  type DrawingContext,
} from './drawings.ts'

const context: DrawingContext = {
  plot: { x: 0, y: 0, width: 100, height: 100 },
  extent: { min: 100, max: 200 },
  from: 0,
  to: 10,
}

const trendline: Drawing = createDrawing(
  'trendline',
  [
    { index: 0, price: 100 },
    { index: 9, price: 200 },
  ],
  { id: 'a', color: '#f0b90b' },
)

const horizontal: Drawing = createDrawing('horizontal', [{ index: 5, price: 150 }], {
  id: 'b',
  color: '#f0b90b',
})

describe('screen mapping', () => {
  it('maps an anchor to the expected pixel', () => {
    // index 0 of 10 slots = centre of the first slot; price 100 is the bottom.
    expect(drawingToScreen({ index: 0, price: 100 }, context)).toEqual({ x: 5, y: 100 })
    expect(drawingToScreen({ index: 9, price: 200 }, context)).toEqual({ x: 95, y: 0 })
  })

  it('round-trips a pixel back to an anchor', () => {
    const point = screenToDrawing(45, 40, context)
    expect(point.index).toBe(4)
    expect(point.price).toBeCloseTo(160, 6)
  })
})

describe('hitTest', () => {
  it('hits a trendline on the line', () => {
    expect(hitTest(trendline, { x: 50, y: 50 }, context)).toBe(true)
  })

  it('misses a trendline that is far away', () => {
    expect(hitTest(trendline, { x: 50, y: 80 }, context)).toBe(false)
  })

  it('respects the tolerance', () => {
    expect(hitTest(trendline, { x: 50, y: 55 }, context, 6)).toBe(true)
    expect(hitTest(trendline, { x: 50, y: 55 }, context, 1)).toBe(false)
  })

  it('hits endpoints', () => {
    expect(hitTest(trendline, { x: 5, y: 100 }, context)).toBe(true)
    expect(hitTest(trendline, { x: 95, y: 0 }, context)).toBe(true)
  })

  it('matches a horizontal line anywhere along its price', () => {
    expect(hitTest(horizontal, { x: 2, y: 50 }, context)).toBe(true)
    expect(hitTest(horizontal, { x: 98, y: 52 }, context)).toBe(true)
    expect(hitTest(horizontal, { x: 98, y: 70 }, context)).toBe(false)
  })

  it('ignores drawings with missing anchors', () => {
    const broken: Drawing = { id: 'c', kind: 'trendline', points: [], color: '#fff' }
    expect(hitTest(broken, { x: 50, y: 50 }, context)).toBe(false)
  })
})

describe('mutations', () => {
  it('translates every anchor', () => {
    const moved = translateDrawing(trendline, 3, -10)
    expect(moved.points).toEqual([
      { index: 3, price: 90 },
      { index: 12, price: 190 },
    ])
    expect(trendline.points[0]).toEqual({ index: 0, price: 100 })
  })

  it('moves one anchor', () => {
    const moved = moveAnchor(trendline, 1, { index: 4, price: 111 })
    expect(moved.points).toEqual([
      { index: 0, price: 100 },
      { index: 4, price: 111 },
    ])
  })

  it('removes by id', () => {
    expect(removeDrawing([trendline, horizontal], 'a')).toEqual([horizontal])
    expect(removeDrawing([trendline], 'missing')).toEqual([trendline])
  })
})

describe('hitTestAnchor', () => {
  it('finds the anchor under the pointer', () => {
    expect(hitTestAnchor(trendline, { x: 6, y: 99 }, context)).toBe(0)
    expect(hitTestAnchor(trendline, { x: 94, y: 2 }, context)).toBe(1)
  })

  it('returns -1 when no anchor is close', () => {
    expect(hitTestAnchor(trendline, { x: 50, y: 50 }, context)).toBe(-1)
  })
})
