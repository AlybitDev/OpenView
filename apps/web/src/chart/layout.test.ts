import { describe, expect, it } from 'vitest'
import { DEFAULT_INSETS, plotRect, studyLayout } from './layout'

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

describe('studyLayout', () => {
  const plot = { x: 10, y: 20, width: 300, height: 200 }

  it('returns the whole plot as the main pane without studies', () => {
    expect(studyLayout(plot, 0)).toEqual({ main: plot, studies: [] })
  })

  it('stacks the studies below the main pane and fills the height', () => {
    const { main, studies } = studyLayout(plot, 2)
    expect(studies).toHaveLength(2)
    const last = studies[1]
    expect(main.y).toBe(20)
    expect(main.height).toBeLessThan(plot.height)
    expect(last?.y).toBe(main.y + main.height + (studies[0]?.height ?? 0))
    expect((last?.y ?? 0) + (last?.height ?? 0)).toBe(plot.y + plot.height)
  })

  it('keeps panes inside the plot', () => {
    for (const pane of studyLayout(plot, 3).studies) {
      expect(pane.x).toBe(plot.x)
      expect(pane.width).toBe(plot.width)
      expect(pane.y).toBeGreaterThanOrEqual(plot.y)
    }
  })
})
