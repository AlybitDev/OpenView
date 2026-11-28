import { describe, expect, it } from 'vitest'
import { DEFAULT_INSETS, plotRect } from './layout'

describe('plotRect', () => {
  it('reserves the axis gutters', () => {
    expect(plotRect(1000, 600)).toEqual({
      x: DEFAULT_INSETS.left,
      y: DEFAULT_INSETS.top,
      width: 1000 - DEFAULT_INSETS.left - DEFAULT_INSETS.right,
      height: 600 - DEFAULT_INSETS.top - DEFAULT_INSETS.bottom,
    })
  })

  it('accepts custom insets', () => {
    expect(plotRect(100, 100, { top: 0, right: 0, bottom: 0, left: 0 })).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    })
  })

  it('never returns negative sizes for a collapsed layout', () => {
    const rect = plotRect(10, 10)
    expect(rect.width).toBe(0)
    expect(rect.height).toBe(0)
  })

  it('keeps the origin non-negative', () => {
    const rect = plotRect(0, 0)
    expect(rect.x).toBeGreaterThanOrEqual(0)
    expect(rect.y).toBeGreaterThanOrEqual(0)
  })
})
