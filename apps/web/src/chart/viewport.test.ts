import { describe, expect, it } from 'vitest'
import {
  panViewport,
  pinchFactor,
  timeAxisZoomFactor,
  tailViewport,
  visibleBars,
  zoomViewport,
  zoomViewportAround,
} from './viewport.ts'

describe('tailViewport', () => {
  it('shows the last bars', () => {
    expect(tailViewport(500, 200)).toEqual({ from: 300, to: 500 })
  })

  it('covers everything when there is less data than requested', () => {
    expect(tailViewport(50, 200)).toEqual({ from: 0, to: 50 })
  })

  it('handles an empty series', () => {
    expect(tailViewport(0, 200)).toEqual({ from: 0, to: 0 })
  })

  it('never asks for zero bars', () => {
    expect(visibleBars(tailViewport(500, 0))).toBe(1)
  })
})

describe('panViewport', () => {
  const viewport = { from: 100, to: 300 }

  it('moves without resizing', () => {
    expect(panViewport(viewport, 50, 500)).toEqual({ from: 150, to: 350 })
    expect(panViewport(viewport, -50, 500)).toEqual({ from: 50, to: 250 })
  })

  it('stops at both ends', () => {
    expect(panViewport(viewport, -1_000, 500)).toEqual({ from: 0, to: 200 })
    expect(panViewport(viewport, 1_000, 500)).toEqual({ from: 300, to: 500 })
  })

  it('keeps the window size at the edges', () => {
    for (const delta of [-500, -1, 0, 1, 500]) {
      expect(visibleBars(panViewport(viewport, delta, 500))).toBe(200)
    }
  })

  it('handles an empty series', () => {
    expect(panViewport(viewport, 10, 0)).toEqual({ from: 0, to: 0 })
  })

  it('shrinks a window larger than the series instead of overrunning it', () => {
    const oversized = { from: 300, to: 500 }
    expect(panViewport(oversized, 10, 50)).toEqual({ from: 0, to: 50 })
    expect(panViewport(oversized, -10, 50)).toEqual({ from: 0, to: 50 })
  })
})

describe('zoomViewport', () => {
  const viewport = { from: 100, to: 300 }

  it('zooms out towards the full series', () => {
    expect(zoomViewport(viewport, 2, 200, 1000)).toEqual({ from: 0, to: 400 })
  })

  it('no-ops when it cannot grow', () => {
    expect(zoomViewport({ from: 0, to: 500 }, 2, 250, 500)).toEqual({ from: 0, to: 500 })
  })

  it('zooms in but never below the minimum bars', () => {
    expect(zoomViewport(viewport, 0.5, 200, 1000)).toEqual({ from: 150, to: 250 })
    expect(visibleBars(zoomViewport(viewport, 0.01, 200, 1000, 20))).toBe(20)
  })

  it('keeps the anchor at the same relative position', () => {
    const anchor = 250
    const before = (anchor - viewport.from) / visibleBars(viewport)
    const next = zoomViewport(viewport, 0.5, anchor, 1000)
    const after = (anchor - next.from) / visibleBars(next)

    expect(after).toBeCloseTo(before, 1)
  })

  it('honours the minimum on tiny series', () => {
    const next = zoomViewport({ from: 0, to: 10 }, 0.5, 5, 10, 20)
    expect(next).toEqual({ from: 0, to: 10 })
  })

  it('ignores invalid factors', () => {
    expect(zoomViewport(viewport, 0, 200, 1000)).toBe(viewport)
    expect(zoomViewport(viewport, Number.NaN, 200, 1000)).toBe(viewport)
  })
})

describe('pinchFactor', () => {
  it('zooms in when the fingers spread', () => {
    expect(pinchFactor(100, 200)).toBe(0.5)
  })

  it('zooms out when the fingers close', () => {
    expect(pinchFactor(200, 100)).toBe(2)
  })

  it('no-ops for a stationary pinch or invalid distances', () => {
    expect(pinchFactor(120, 120)).toBe(1)
    expect(pinchFactor(0, 120)).toBe(1)
    expect(pinchFactor(120, 0)).toBe(1)
    expect(pinchFactor(Number.NaN, 120)).toBe(1)
  })
})

describe('timeAxisZoomFactor', () => {
  it('zooms out when the axis is dragged right and in when dragged left', () => {
    expect(timeAxisZoomFactor(0)).toBe(1)
    expect(timeAxisZoomFactor(160)).toBeCloseTo(2, 6)
    expect(timeAxisZoomFactor(-160)).toBeCloseTo(0.5, 6)
  })
})

describe('zoomViewportAround', () => {
  const viewport = { from: 100, to: 300 }

  it('places the anchor at the requested ratio', () => {
    const next = zoomViewportAround(viewport, 0.5, 200, 0.25, 1000)
    expect(next).toEqual({ from: 175, to: 275 })
  })

  it('matches zoomViewport when the ratio is the current one', () => {
    expect(zoomViewportAround(viewport, 2, 200, 0.5, 1000)).toEqual(
      zoomViewport(viewport, 2, 200, 1000),
    )
  })

  it('clamps the ratio and the window to the series', () => {
    expect(zoomViewportAround(viewport, 1, 200, 2, 1000)).toEqual(
      zoomViewportAround(viewport, 1, 200, 1, 1000),
    )
    expect(zoomViewportAround(viewport, 1, 200, -5, 1000)).toEqual(
      zoomViewportAround(viewport, 1, 200, 0, 1000),
    )
    expect(zoomViewportAround({ from: 0, to: 100 }, 10, 50, 0.5, 100)).toEqual({
      from: 0,
      to: 100,
    })
  })
})
