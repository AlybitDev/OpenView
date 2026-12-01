import { describe, expect, it } from 'vitest'
import { CLICK_SLOP, cancelAction, channelAnchor, isDrag } from './gestures.ts'

describe('isDrag', () => {
  it('treats travel under the slop as a click and the slop itself as a drag', () => {
    const start = { x: 20, y: 20 }
    expect(isDrag(start, { x: 20 + CLICK_SLOP - 0.1, y: 20 })).toBe(false)
    expect(isDrag(start, { x: 20 + CLICK_SLOP, y: 20 })).toBe(true)
    expect(isDrag(start, { x: 23, y: 24 })).toBe(true)
  })

  it('measures raw pointer travel, not the snapped anchor distance', () => {
    // Magnet can move an anchor far beyond the finger: a 1 px raw move across
    // an OHLC midpoint can snap the two anchors a whole candle range apart.
    // Only the raw positions decide whether the gesture was a drag.
    const rawStart = { x: 40, y: 50 }
    const rawCurrent = { x: 41, y: 50 }
    const snappedStart = { x: 40, y: 100 }
    const snappedCurrent = { x: 40, y: 0 }

    expect(
      Math.hypot(snappedCurrent.x - snappedStart.x, snappedCurrent.y - snappedStart.y),
    ).toBeGreaterThan(CLICK_SLOP)
    expect(isDrag(rawStart, rawCurrent)).toBe(false)
  })
})

describe('cancelAction', () => {
  it('keeps a three-click channel even after a large drag', () => {
    expect(cancelAction(true, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe('keep')
  })

  it('discards a motionless tap, even when magnet snaps the anchors apart', () => {
    // The raw move is 1 px; the snapped anchors can sit a whole range apart.
    expect(cancelAction(false, { x: 40, y: 50 }, { x: 41, y: 50 })).toBe('discard')
  })

  it('commits once the raw travel reaches the slop', () => {
    expect(cancelAction(false, { x: 0, y: 0 }, { x: 0, y: CLICK_SLOP })).toBe('commit')
  })
})

describe('channelAnchor', () => {
  const first = { index: 0, price: 100 }
  const second = { index: 4, price: 120 }
  const level = { index: 2, price: 110 }

  it('completes only on the third click', () => {
    const one = channelAnchor([], first)
    expect(one).toEqual({ anchors: [first], complete: false })

    const two = channelAnchor(one.anchors, second)
    expect(two).toEqual({ anchors: [first, second], complete: false })

    const three = channelAnchor(two.anchors, level)
    expect(three).toEqual({ anchors: [first, second, level], complete: true })
  })

  it('survives a cancel after the first drag and completes on the next two clicks', () => {
    const anchors = [first]
    expect(cancelAction(true, { x: 10, y: 10 }, { x: 80, y: 80 })).toBe('keep')

    const secondStep = channelAnchor(anchors, second)
    expect(secondStep.complete).toBe(false)

    const thirdStep = channelAnchor(secondStep.anchors, level)
    expect(thirdStep.complete).toBe(true)
    expect(thirdStep.anchors).toEqual([first, second, level])
  })
})
