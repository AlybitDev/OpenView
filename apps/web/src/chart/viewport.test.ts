import { describe, expect, it } from 'vitest'
import { clampView, panView, viewWindow, zoomView, MIN_BARS } from './viewport.ts'

describe('view', () => {
  const view = { bars: 100, offset: 0 }

  it('pans by fractions of a bar', () => {
    expect(panView(view, -0.25, 500).offset).toBe(-0.25)
  })

  it('scrolls into the future but keeps bars on screen', () => {
    expect(panView(view, 1000, 500).offset).toBe(96)
    expect(panView(view, -1000, 500).offset).toBe(-496)
  })

  it('keeps the anchored bar in place while zooming', () => {
    const at = (v: typeof view) => viewWindow(v, 500).from + v.bars * 0.25
    expect(at(zoomView(view, 0.5, 0.25, 500))).toBeCloseTo(at(view))
  })

  it('accumulates tiny zoom steps', () => {
    let next = view
    for (let i = 0; i < 10; i += 1) next = zoomView(next, 1.001, 1, 500)
    expect(next.bars).toBeGreaterThan(100.9)
  })

  it('never goes below the minimum or ignores a bad factor', () => {
    expect(clampView({ bars: 1, offset: 0 }, 500).bars).toBe(MIN_BARS)
    expect(zoomView(view, Number.NaN, 0.5, 500)).toBe(view)
  })
})
