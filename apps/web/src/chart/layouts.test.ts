import { describe, expect, it } from 'vitest'
import { LAYOUTS, layoutForCount } from './layouts.ts'

describe('layoutForCount', () => {
  it('returns the grid shape for every offered count', () => {
    expect(layoutForCount(1)).toEqual({ count: 1, columns: 1, rows: 1 })
    expect(layoutForCount(2)).toEqual({ count: 2, columns: 2, rows: 1 })
    expect(layoutForCount(4)).toEqual({ count: 4, columns: 2, rows: 2 })
    expect(layoutForCount(6)).toEqual({ count: 6, columns: 3, rows: 2 })
    expect(layoutForCount(16)).toEqual({ count: 16, columns: 4, rows: 4 })
  })

  it('offers every count exactly once, in order', () => {
    const counts = LAYOUTS.map((layout) => layout.count)
    expect(counts).toEqual([...counts].sort((a, b) => a - b))
    expect(new Set(counts).size).toBe(counts.length)
  })

  it('never asks for more cells than the grid holds', () => {
    for (const layout of LAYOUTS) {
      expect(layout.columns * layout.rows).toBeGreaterThanOrEqual(layout.count)
      expect(layout.columns).toBeGreaterThan(0)
      expect(layout.rows).toBeGreaterThan(0)
    }
  })
})
