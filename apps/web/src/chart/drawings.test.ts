import { describe, expect, it } from 'vitest'
import {
  angleBetween,
  createDrawing,
  disjointChannelBand,
  disjointChannelEnd,
  disjointChannelScreens,
  drawingAnchors,
  FIB_LEVELS,
  flatTopBottomScreens,
  lineSpan,
  rayEnd,
  drawingToScreen,
  hitTest,
  hitTestAnchor,
  measureBetween,
  moveAnchor,
  parallelChannelLine,
  pitchforkScreens,
  rebaseDrawings,
  regressionChannelScreens,
  removeDrawing,
  screenToDrawing,
  snapPrice,
  stampDrawingTimes,
  translateDrawing,
  type Drawing,
  type DrawingContext,
} from './drawings.ts'
import type { Candle } from './types.ts'

const context: DrawingContext = {
  plot: { x: 0, y: 0, width: 100, height: 100 },
  extent: { min: 100, max: 200 },
  from: 0,
  to: 10,
  barCount: 10,
  closeAt: () => undefined,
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

const horizontalRay: Drawing = createDrawing('horizontal-ray', [{ index: 2, price: 150 }], {
  id: 'hr',
  color: '#f0b90b',
})

const vertical: Drawing = createDrawing('vertical', [{ index: 5, price: 150 }], {
  id: 'v',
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

  it('matches a vertical line anywhere along its time', () => {
    expect(hitTest(vertical, { x: 55, y: 2 }, context)).toBe(true)
    expect(hitTest(vertical, { x: 57, y: 98 }, context)).toBe(true)
    expect(hitTest(vertical, { x: 70, y: 50 }, context)).toBe(false)
  })

  it('only matches a horizontal ray in front of its origin', () => {
    // The anchor sits at index 2, i.e. x = 25.
    expect(hitTest(horizontalRay, { x: 90, y: 51 }, context)).toBe(true)
    expect(hitTest(horizontalRay, { x: 10, y: 51 }, context)).toBe(false)
    expect(hitTest(horizontalRay, { x: 90, y: 70 }, context)).toBe(false)
  })

  it('ignores drawings with missing anchors', () => {
    const broken: Drawing = { id: 'c', kind: 'trendline', points: [], color: '#fff' }
    expect(hitTest(broken, { x: 50, y: 50 }, context)).toBe(false)
  })
})

const ray: Drawing = createDrawing('ray', trendline.points, { id: 'r', color: '#f0b90b' })
const rectangle: Drawing = createDrawing(
  'rectangle',
  [
    { index: 1, price: 120 },
    { index: 6, price: 180 },
  ],
  { id: 'rect', color: '#f0b90b' },
)
const fibonacci: Drawing = createDrawing(
  'fibonacci',
  [
    { index: 0, price: 100 },
    { index: 9, price: 200 },
  ],
  { id: 'fib', color: '#f0b90b' },
)

describe('rays', () => {
  it('extends to the plot edge in the drawing direction', () => {
    const end = rayEnd({ x: 50, y: 50 }, { x: 70, y: 60 }, context.plot)
    expect(end.x).toBeCloseTo(100, 6)
    expect(end.y).toBeCloseTo(75, 6)
  })

  it('hits along the extension beyond the second anchor', () => {
    // The trendline runs 5,100 -> 95,0; the extension continues past 95.
    expect(hitTest(ray, { x: 60, y: 40 }, context)).toBe(true)
  })

  it('misses behind the origin', () => {
    expect(hitTest(ray, { x: 0, y: 105 }, context)).toBe(false)
  })
})

describe('rectangles', () => {
  it('hits inside the shape', () => {
    expect(hitTest(rectangle, { x: 30, y: 60 }, context)).toBe(true)
  })

  it('hits the border', () => {
    expect(hitTest(rectangle, { x: 15, y: 40 }, context)).toBe(true)
  })

  it('misses outside', () => {
    expect(hitTest(rectangle, { x: 90, y: 90 }, context)).toBe(false)
  })
})

describe('fibonacci', () => {
  it('hits every level', () => {
    for (const level of FIB_LEVELS) {
      const y = 100 + (0 - 100) * level
      expect(hitTest(fibonacci, { x: 50, y }, context)).toBe(true)
    }
  })

  it('misses between levels', () => {
    expect(hitTest(fibonacci, { x: 50, y: 70 }, context, 3)).toBe(false)
  })
})

const channel: Drawing = createDrawing(
  'parallel-channel',
  [
    { index: 0, price: 100 },
    { index: 9, price: 200 },
    { index: 0, price: 150 },
  ],
  { id: 'channel', color: '#f0b90b' },
)

describe('parallel channels', () => {
  // The anchors map to (5,100), (95,0) and (5,50); the offset line runs to
  // (95,-50), so the channel is a parallelogram between y = 50 and y = 0 at
  // the middle of the plot.
  it('places the offset line through the third anchor with the base slope', () => {
    const [from, to] = parallelChannelLine({ x: 5, y: 100 }, { x: 95, y: 0 }, { x: 5, y: 50 })
    expect(from).toEqual({ x: 5, y: 50 })
    expect(to).toEqual({ x: 95, y: -50 })
  })

  it('keeps the base span when the third anchor is clicked mid-channel', () => {
    const [from, to] = parallelChannelLine({ x: 5, y: 100 }, { x: 95, y: 0 }, { x: 50, y: 25 })
    expect(from).toEqual({ x: 5, y: 75 })
    expect(to).toEqual({ x: 95, y: -25 })
  })

  it('keeps a vertical baseline vertical', () => {
    const [from, to] = parallelChannelLine({ x: 40, y: 90 }, { x: 40, y: 10 }, { x: 60, y: 70 })
    expect(from).toEqual({ x: 60, y: 70 })
    expect(to).toEqual({ x: 60, y: -10 })
  })

  it('hits both lines', () => {
    expect(hitTest(channel, { x: 50, y: 50 }, context)).toBe(true)
    expect(hitTest(channel, { x: 50, y: 0 }, context)).toBe(true)
  })

  it('hits the filled area between the lines', () => {
    expect(hitTest(channel, { x: 50, y: 25 }, context)).toBe(true)
  })

  it('misses outside the channel', () => {
    expect(hitTest(channel, { x: 50, y: -20 }, context)).toBe(false)
    expect(hitTest(channel, { x: 50, y: 80 }, context)).toBe(false)
  })

  it('respects the tolerance', () => {
    expect(hitTest(channel, { x: 50, y: -4 }, context, 6)).toBe(true)
    expect(hitTest(channel, { x: 50, y: -4 }, context, 1)).toBe(false)
  })

  it('ignores a channel without its offset anchor', () => {
    const broken: Drawing = {
      id: 'broken',
      kind: 'parallel-channel',
      points: channel.points.slice(0, 2),
      color: '#fff',
    }
    expect(hitTest(broken, { x: 50, y: 0 }, context)).toBe(false)
  })
})

const flatTopBottom: Drawing = createDrawing(
  'flat-top-bottom',
  [
    { index: 0, price: 175 },
    { index: 9, price: 125 },
    // The third anchor's index is ignored: the flat line spans the trend range,
    // so it cannot be used to slide the boundary sideways.
    { index: 3, price: 100 },
  ],
  { id: 'flat', color: '#f0b90b' },
)

describe('flat top/bottom', () => {
  // The anchors map to (5,25) and (95,75); price 100 maps to y = 100, so the
  // flat boundary runs from (5,100) to (95,100).
  it('spans the trend line range at the third anchor price', () => {
    const channel = flatTopBottomScreens(flatTopBottom, context)
    expect(channel).not.toBeNull()
    if (!channel) return
    expect(channel.base).toEqual([
      { x: 5, y: 25 },
      { x: 95, y: 75 },
    ])
    expect(channel.flat).toEqual([
      { x: 5, y: 100 },
      { x: 95, y: 100 },
    ])
  })

  it('centres the level handle on the flat boundary', () => {
    expect(drawingAnchors(flatTopBottom, context)).toEqual([
      { x: 5, y: 25 },
      { x: 95, y: 75 },
      { x: 50, y: 100 },
    ])
    expect(hitTestAnchor(flatTopBottom, { x: 50, y: 100 }, context)).toBe(2)
  })

  it('hits both lines and the area between them', () => {
    expect(hitTest(flatTopBottom, { x: 50, y: 50 }, context)).toBe(true)
    expect(hitTest(flatTopBottom, { x: 90, y: 100 }, context)).toBe(true)
    expect(hitTest(flatTopBottom, { x: 50, y: 75 }, context)).toBe(true)
  })

  it('misses outside the shape', () => {
    expect(hitTest(flatTopBottom, { x: 50, y: 36 }, context)).toBe(false)
    expect(hitTest(flatTopBottom, { x: 50, y: 120 }, context)).toBe(false)
    expect(hitTest(flatTopBottom, { x: 2, y: 75 }, context)).toBe(false)
  })

  it('respects the tolerance above the sloped line', () => {
    expect(hitTest(flatTopBottom, { x: 50, y: 36 }, context, 20)).toBe(true)
    expect(hitTest(flatTopBottom, { x: 50, y: 36 }, context, 6)).toBe(false)
  })

  it('fills both lobes when the flat level crosses the trend line', () => {
    // Price 150 maps to y = 50, halfway between the anchors' y = 25 and 75, so
    // the boundaries cross in the middle and the outline is a bowtie.
    const crossing: Drawing = {
      ...flatTopBottom,
      points: [
        { index: 0, price: 175 },
        { index: 9, price: 125 },
        { index: 4, price: 150 },
      ],
    }
    const channel = flatTopBottomScreens(crossing, context)
    expect(channel?.flat[0].y).toBe(50)
    expect(hitTest(crossing, { x: 20, y: 45 }, context)).toBe(true)
    expect(hitTest(crossing, { x: 80, y: 55 }, context)).toBe(true)
    expect(hitTest(crossing, { x: 20, y: 60 }, context)).toBe(false)
  })

  it('keeps the sloped line selectable before the level is placed', () => {
    const partial: Drawing = {
      ...flatTopBottom,
      points: flatTopBottom.points.slice(0, 2),
    }
    expect(flatTopBottomScreens(partial, context)).toBeNull()
    expect(hitTest(partial, { x: 50, y: 50 }, context)).toBe(true)
    expect(hitTest(partial, { x: 50, y: 100 }, context)).toBe(false)
  })
})

const disjoint: Drawing = createDrawing(
  'disjoint-channel',
  [
    { index: 0, price: 180 },
    { index: 6, price: 140 },
    { index: 2, price: 120 },
    // Only the fourth anchor's index is read: index 8 maps to x = 85.
    { index: 8, price: 100 },
  ],
  { id: 'disjoint', color: '#f0b90b' },
)

describe('disjoint channels', () => {
  // The anchors map to (5,20), (65,60) and (25,80); the second line runs
  // parallel from (25,80) to (85,120) at the fourth anchor's time.
  it('keeps the second line parallel and ends it at the fourth time', () => {
    const channel = disjointChannelScreens(disjoint, context)
    expect(channel).not.toBeNull()
    if (!channel) return
    expect(channel.base[0].x).toBe(5)
    expect(channel.base[0].y).toBeCloseTo(20, 6)
    expect(channel.base[1]).toEqual({ x: 65, y: 60 })
    expect(channel.parallel[0]).toEqual({ x: 25, y: 80 })
    expect(channel.parallel[1].x).toBe(85)
    expect(channel.parallel[1].y).toBeCloseTo(120, 6)
  })

  it('ignores the fourth anchor price', () => {
    const moved: Drawing = {
      ...disjoint,
      points: disjoint.points.map((point, index) =>
        index === 3 ? { ...point, price: 999 } : point,
      ),
    }
    expect(disjointChannelScreens(moved, context)).toEqual(
      disjointChannelScreens(disjoint, context),
    )
  })

  it('fills only the bars both lines cover', () => {
    const channel = disjointChannelScreens(disjoint, context)
    expect(channel).not.toBeNull()
    if (!channel) return
    const band = disjointChannelBand(channel)
    expect(band).not.toBeNull()
    if (!band) return
    expect(band[0].x).toBe(25)
    expect(band[1].x).toBe(65)
    expect(band[2].x).toBe(65)
    expect(band[3].x).toBe(25)
    expect(band[0].y).toBeCloseTo(20 + 40 / 3, 6)
    expect(band[1].y).toBeCloseTo(60, 6)
    expect(band[2].y).toBeCloseTo(80 + (40 * 2) / 3, 6)
    expect(band[3].y).toBeCloseTo(80, 6)
  })

  it('has no band when the lines do not overlap in time', () => {
    const apart: Drawing = {
      ...disjoint,
      points: [
        { index: 0, price: 180 },
        { index: 2, price: 140 },
        { index: 6, price: 120 },
        { index: 8, price: 100 },
      ],
    }
    const channel = disjointChannelScreens(apart, context)
    expect(channel).not.toBeNull()
    if (!channel) return
    expect(disjointChannelBand(channel)).toBeNull()
  })

  it('hits both lines and the area between them', () => {
    expect(hitTest(disjoint, { x: 35, y: 40 }, context)).toBe(true)
    expect(hitTest(disjoint, { x: 55, y: 100 }, context)).toBe(true)
    expect(hitTest(disjoint, { x: 45, y: 60 }, context)).toBe(true)
  })

  it('misses outside the overlap and beyond the lines', () => {
    // x = 15 is on the first line's span but before the second line starts.
    expect(hitTest(disjoint, { x: 15, y: 50 }, context)).toBe(false)
    expect(hitTest(disjoint, { x: 45, y: 20 }, context)).toBe(false)
    expect(hitTest(disjoint, { x: 45, y: 110 }, context)).toBe(false)
  })

  it('does not select an invisible connector when the spans only touch', () => {
    // The first line ends at the second line's start, so there is no fill at
    // all: x = 25 holds the two endpoints but nothing between them.
    const touching: Drawing = createDrawing(
      'disjoint-channel',
      [
        { index: 0, price: 180 },
        { index: 2, price: 180 },
        { index: 2, price: 120 },
        { index: 4, price: 120 },
      ],
      { id: 'touching', color: '#f0b90b' },
    )
    const channel = disjointChannelScreens(touching, context)
    expect(channel).not.toBeNull()
    if (!channel) return
    expect(disjointChannelBand(channel)).toBeNull()
    expect(hitTest(touching, { x: 25, y: 50 }, context)).toBe(false)
    // The visible endpoints at the touching time stay selectable.
    expect(hitTest(touching, { x: 25, y: 20 }, context)).toBe(true)
    expect(hitTest(touching, { x: 25, y: 80 }, context)).toBe(true)
  })

  it('places four handles, with the end handle on the derived line', () => {
    const anchors = drawingAnchors(disjoint, context)
    expect(anchors).toHaveLength(4)
    expect(anchors[0]?.x).toBe(5)
    expect(anchors[0]?.y).toBeCloseTo(20, 6)
    expect(anchors[1]).toEqual({ x: 65, y: 60 })
    expect(anchors[2]).toEqual({ x: 25, y: 80 })
    expect(anchors[3]?.x).toBe(85)
    expect(anchors[3]?.y).toBeCloseTo(120, 6)
    expect(hitTestAnchor(disjoint, { x: 85, y: 120 }, context)).toBe(3)
  })

  it('lays the second line out with the first span while it is placed', () => {
    const placing: Drawing = { ...disjoint, points: disjoint.points.slice(0, 3) }
    const channel = disjointChannelScreens(placing, context)
    expect(channel?.parallel[1].x).toBe(85)
  })

  it('keeps the first line selectable before the third anchor', () => {
    const partial: Drawing = { ...disjoint, points: disjoint.points.slice(0, 2) }
    expect(disjointChannelScreens(partial, context)).toBeNull()
    expect(hitTest(partial, { x: 35, y: 40 }, context)).toBe(true)
    expect(hitTest(partial, { x: 45, y: 60 }, context)).toBe(false)
  })

  it('keeps a vertical first line vertical', () => {
    const verticalLine: Drawing = {
      ...disjoint,
      points: [
        { index: 5, price: 180 },
        { index: 5, price: 120 },
        { index: 2, price: 100 },
        { index: 8, price: 100 },
      ],
    }
    const channel = disjointChannelScreens(verticalLine, context)
    expect(channel).not.toBeNull()
    if (!channel) return
    expect(channel.base[0].x).toBe(55)
    expect(channel.base[0].y).toBeCloseTo(20, 6)
    expect(channel.base[1]).toEqual({ x: 55, y: 80 })
    expect(channel.parallel).toEqual([
      { x: 25, y: 100 },
      { x: 25, y: 160 },
    ])
    // There is no end-time handle to drag on a vertical line.
    expect(drawingAnchors(verticalLine, context)).toHaveLength(3)
    expect(hitTest(verticalLine, { x: 55, y: 50 }, context)).toBe(true)
    expect(hitTest(verticalLine, { x: 25, y: 130 }, context)).toBe(true)
    expect(hitTest(verticalLine, { x: 40, y: 60 }, context)).toBe(false)
  })
})

describe('disjointChannelEnd', () => {
  it("matches the first line's bar span and price slope", () => {
    expect(disjointChannelEnd(disjoint.points.slice(0, 3))).toEqual({ index: 8, price: 80 })
  })

  it('returns null until all three placement anchors exist', () => {
    expect(disjointChannelEnd(disjoint.points.slice(0, 2))).toBeNull()
  })
})

describe('pitchforks', () => {
  // The anchors map to (5,20), (25,30) and (65,10); that base's midpoint is
  // (45,20), level with the first anchor, so the median runs horizontally to
  // the right edge at y = 20.
  const fork: Drawing = createDrawing(
    'pitchfork',
    [
      { index: 0, price: 180 },
      { index: 2, price: 170 },
      { index: 6, price: 190 },
    ],
    { id: 'fork', color: '#f0b90b' },
  )

  it('runs the median through the base midpoint', () => {
    const geometry = pitchforkScreens(fork, context)
    expect(geometry).not.toBeNull()
    if (!geometry) return
    expect(geometry.median[0].x).toBe(5)
    expect(geometry.median[0].y).toBeCloseTo(20, 6)
    expect(geometry.median[1].x).toBe(100)
    expect(geometry.median[1].y).toBeCloseTo(20, 6)
    expect(geometry.base[0].x).toBe(25)
    expect(geometry.base[0].y).toBeCloseTo(30, 6)
    expect(geometry.base[1].x).toBe(65)
    expect(geometry.base[1].y).toBeCloseTo(10, 6)
  })

  it('draws both tines parallel through the base ends', () => {
    const geometry = pitchforkScreens(fork, context)
    expect(geometry).not.toBeNull()
    if (!geometry) return
    expect(geometry.tines[0][0].x).toBe(25)
    expect(geometry.tines[0][0].y).toBeCloseTo(30, 6)
    expect(geometry.tines[0][1].x).toBe(100)
    expect(geometry.tines[0][1].y).toBeCloseTo(30, 6)
    expect(geometry.tines[1][0].x).toBe(65)
    expect(geometry.tines[1][0].y).toBeCloseTo(10, 6)
    expect(geometry.tines[1][1].x).toBe(100)
    expect(geometry.tines[1][1].y).toBeCloseTo(10, 6)
  })

  it('keeps the tines parallel when the median is sloped', () => {
    const sloped: Drawing = {
      ...fork,
      points: [
        { index: 0, price: 200 },
        { index: 2, price: 170 },
        { index: 6, price: 190 },
      ],
    }
    const geometry = pitchforkScreens(sloped, context)
    expect(geometry).not.toBeNull()
    if (!geometry) return

    const slope = ([from, to]: [{ x: number; y: number }, { x: number; y: number }]) =>
      (to.y - from.y) / (to.x - from.x)
    expect(slope(geometry.median)).toBeCloseTo(0.5, 6)
    expect(slope(geometry.tines[0])).toBeCloseTo(0.5, 6)
    expect(slope(geometry.tines[1])).toBeCloseTo(0.5, 6)
    // The median still passes exactly through the base midpoint.
    expect(geometry.median[1].y).toBeCloseTo(47.5, 6)
    expect(geometry.tines[0][1].y).toBeCloseTo(67.5, 6)
    expect(geometry.tines[1][1].y).toBeCloseTo(27.5, 6)
  })

  it('extends the rays across the plot even when an anchor is off-screen', () => {
    const panned: Drawing = {
      ...fork,
      points: [
        { index: -5, price: 180 },
        { index: 2, price: 170 },
        { index: 6, price: 190 },
      ],
    }
    const geometry = pitchforkScreens(panned, context)
    expect(geometry).not.toBeNull()
    if (!geometry) return
    expect(geometry.median[0].x).toBe(-45)
    expect(geometry.median[1].x).toBe(100)
    expect(geometry.median[1].y).toBeCloseTo(20, 6)
    expect(geometry.tines[0][1].x).toBe(100)
    expect(geometry.tines[0][1].y).toBeCloseTo(30, 6)
    expect(geometry.tines[1][1].x).toBe(100)
    expect(geometry.tines[1][1].y).toBeCloseTo(10, 6)
  })

  it('hits the median, both tines and the base', () => {
    expect(hitTest(fork, { x: 50, y: 20 }, context)).toBe(true)
    expect(hitTest(fork, { x: 50, y: 30 }, context)).toBe(true)
    expect(hitTest(fork, { x: 70, y: 10 }, context)).toBe(true)
    expect(hitTest(fork, { x: 35, y: 25 }, context)).toBe(true)
  })

  it('does not select the empty area between the lines', () => {
    expect(hitTest(fork, { x: 55, y: 22 }, context, 1)).toBe(false)
    expect(hitTest(fork, { x: 90, y: 50 }, context)).toBe(false)
    expect(hitTest(fork, { x: -20, y: 20 }, context)).toBe(false)
  })

  it('places handles on the three anchors', () => {
    const anchors = drawingAnchors(fork, context)
    expect(anchors).toHaveLength(3)
    expect(anchors[0]?.x).toBe(5)
    expect(anchors[0]?.y).toBeCloseTo(20, 6)
    expect(anchors[1]?.x).toBe(25)
    expect(anchors[1]?.y).toBeCloseTo(30, 6)
    expect(anchors[2]?.x).toBe(65)
    expect(anchors[2]?.y).toBeCloseTo(10, 6)
    expect(hitTestAnchor(fork, { x: 65, y: 10 }, context)).toBe(2)
  })

  it('has no geometry until all three anchors exist', () => {
    const partial: Drawing = { ...fork, points: fork.points.slice(0, 2) }
    expect(pitchforkScreens(partial, context)).toBeNull()
    expect(hitTest(partial, { x: 15, y: 25 }, context)).toBe(true)
    expect(hitTest(partial, { x: 50, y: 20 }, context)).toBe(false)
  })

  it('keeps the base selectable when the median has no direction', () => {
    // The first anchor sits exactly on the base midpoint: there is no median
    // slope to extend, but the base the user placed must stay selectable.
    const degenerate: Drawing = {
      ...fork,
      points: [
        { index: 4, price: 180 },
        { index: 2, price: 170 },
        { index: 6, price: 190 },
      ],
    }
    expect(pitchforkScreens(degenerate, context)).toBeNull()
    expect(hitTest(degenerate, { x: 45, y: 20 }, context)).toBe(true)
    expect(hitTest(degenerate, { x: 80, y: 20 }, context)).toBe(false)
  })
})

describe('Schiff pitchforks', () => {
  // Same anchors as the standard fork: (5,20), (25,30) and (65,10). Schiff
  // keeps the first anchor's x but starts the median halfway down to the base
  // start, at (5,25), which changes the median slope and the parallel tines.
  const schiff: Drawing = createDrawing(
    'schiff-pitchfork',
    [
      { index: 0, price: 180 },
      { index: 2, price: 170 },
      { index: 6, price: 190 },
    ],
    { id: 'schiff', color: '#f0b90b' },
  )

  it('starts the median halfway between the first anchor and the base', () => {
    const geometry = pitchforkScreens(schiff, context)
    expect(geometry).not.toBeNull()
    if (!geometry) return
    expect(geometry.median[0].x).toBe(5)
    expect(geometry.median[0].y).toBeCloseTo(25, 6)
    expect(geometry.median[1].x).toBe(100)
    expect(geometry.median[1].y).toBeCloseTo(13.125, 6)
  })

  it('still bisects the base and keeps both tines parallel', () => {
    const geometry = pitchforkScreens(schiff, context)
    expect(geometry).not.toBeNull()
    if (!geometry) return

    const slope = ([from, to]: [{ x: number; y: number }, { x: number; y: number }]) =>
      (to.y - from.y) / (to.x - from.x)
    expect(slope(geometry.median)).toBeCloseTo(-0.125, 6)
    expect(slope(geometry.tines[0])).toBeCloseTo(-0.125, 6)
    expect(slope(geometry.tines[1])).toBeCloseTo(-0.125, 6)

    // The median still passes exactly through the base midpoint (45, 20).
    expect(geometry.median[0].y + slope(geometry.median) * (45 - 5)).toBeCloseTo(20, 6)
    expect(geometry.tines[0][1].x).toBe(100)
    expect(geometry.tines[0][1].y).toBeCloseTo(20.625, 6)
    expect(geometry.tines[1][1].x).toBe(100)
    expect(geometry.tines[1][1].y).toBeCloseTo(5.625, 6)
  })

  it('leaves the handles on the three anchors', () => {
    const anchors = drawingAnchors(schiff, context)
    expect(anchors).toHaveLength(3)
    expect(anchors[0]?.x).toBe(5)
    expect(anchors[0]?.y).toBeCloseTo(20, 6)
    expect(anchors[1]?.x).toBe(25)
    expect(anchors[1]?.y).toBeCloseTo(30, 6)
    expect(anchors[2]?.x).toBe(65)
    expect(anchors[2]?.y).toBeCloseTo(10, 6)
    // The median's shifted start is not a fourth handle.
    expect(hitTestAnchor(schiff, { x: 5, y: 25 }, context, 4)).toBe(-1)
  })

  it('hits the shifted median, the tines and the base', () => {
    expect(hitTest(schiff, { x: 50, y: 19.5 }, context, 1)).toBe(true)
    expect(hitTest(schiff, { x: 50, y: 26.875 }, context, 1)).toBe(true)
    expect(hitTest(schiff, { x: 70, y: 9.375 }, context, 1)).toBe(true)
    expect(hitTest(schiff, { x: 35, y: 25 }, context, 1)).toBe(true)
  })

  it('does not select the empty area between the lines', () => {
    expect(hitTest(schiff, { x: 55, y: 22 }, context, 1)).toBe(false)
  })
})

const regressionCloses = [100, 120, 110, 140, 130]
const regressionContext: DrawingContext = {
  ...context,
  barCount: regressionCloses.length,
  closeAt: (index) => regressionCloses[index],
}
const regressionTrend: Drawing = createDrawing(
  'regression-trend',
  [
    { index: 0, price: 999 },
    { index: 4, price: 0 },
  ],
  { id: 'regression', color: '#f0b90b' },
)

describe('regression trends', () => {
  // Closes 100, 120, 110, 140, 130 fit y = 104 + 8x with a residual standard
  // deviation of sqrt(72). The anchors' prices are deliberately wrong.
  it('fits closes over the selected bars, not the anchor prices', () => {
    const channel = regressionChannelScreens(regressionTrend, regressionContext)
    expect(channel).not.toBeNull()
    if (!channel) return
    expect(channel.base[0]).toEqual({ x: 5, y: 96 })
    expect(channel.base[1]).toEqual({ x: 45, y: 64 })
  })

  it('puts the handles on the fitted base line', () => {
    expect(drawingAnchors(regressionTrend, regressionContext)).toEqual([
      { x: 5, y: 96 },
      { x: 45, y: 64 },
    ])
    expect(hitTestAnchor(regressionTrend, { x: 5, y: 96 }, regressionContext)).toBe(0)
    expect(hitTestAnchor(regressionTrend, { x: 45, y: 64 }, regressionContext)).toBe(1)
  })

  it('hits the base and both bands', () => {
    expect(hitTest(regressionTrend, { x: 25, y: 80 }, regressionContext)).toBe(true)
    expect(hitTest(regressionTrend, { x: 25, y: 80 - Math.sqrt(72) }, regressionContext)).toBe(true)
    expect(hitTest(regressionTrend, { x: 25, y: 80 + Math.sqrt(72) }, regressionContext)).toBe(true)
  })

  it('hits the area between the bands', () => {
    // One pixel of tolerance: y = 76 is four pixels from the base and more
    // than four from both bands, so only the fill can match.
    expect(hitTest(regressionTrend, { x: 25, y: 76 }, regressionContext, 1)).toBe(true)
  })

  it('misses above, below and outside the range', () => {
    expect(hitTest(regressionTrend, { x: 25, y: 60 }, regressionContext)).toBe(false)
    expect(hitTest(regressionTrend, { x: 25, y: 100 }, regressionContext)).toBe(false)
    expect(hitTest(regressionTrend, { x: 55, y: 80 }, regressionContext)).toBe(false)
  })

  it('cannot be fitted on one bar, but its fallback segment stays selectable', () => {
    const single: Drawing = {
      ...regressionTrend,
      points: [
        { index: 2, price: 100 },
        { index: 2, price: 200 },
      ],
    }
    // The fallback is the vertical span x = 25, y = 0..100.
    expect(regressionChannelScreens(single, regressionContext)).toBeNull()
    expect(hitTest(single, { x: 25, y: 50 }, regressionContext)).toBe(true)
    expect(hitTest(single, { x: 60, y: 50 }, regressionContext)).toBe(false)
  })
})

const extended: Drawing = createDrawing('extended', trendline.points, {
  id: 'ext',
  color: '#f0b90b',
})
const crossline: Drawing = createDrawing('crossline', [{ index: 5, price: 150 }], {
  id: 'cross',
  color: '#f0b90b',
})

describe('extended lines', () => {
  it('spans the whole plot, not just the anchors', () => {
    const [from, to] = lineSpan({ x: 50, y: 50 }, { x: 70, y: 60 }, context.plot)
    expect(Math.min(from.x, to.x)).toBeCloseTo(0, 6)
    expect(Math.max(from.x, to.x)).toBeCloseTo(100, 6)
    expect(Math.min(from.y, to.y)).toBeCloseTo(25, 6)
    expect(Math.max(from.y, to.y)).toBeCloseTo(75, 6)
  })

  it('handles a vertical line without dividing by a zero x delta', () => {
    const [from, to] = lineSpan({ x: 40, y: 20 }, { x: 40, y: 90 }, context.plot)
    expect(from).toEqual({ x: 40, y: 0 })
    expect(to).toEqual({ x: 40, y: 100 })
  })

  it('hits past the second anchor along the tangent line', () => {
    // The trendline runs 5,100 -> 95,0, so (100, -5) is on its extension.
    expect(hitTest(extended, { x: 100, y: -5 }, context)).toBe(true)
    expect(hitTest(extended, { x: 50, y: 50 }, context)).toBe(true)
  })

  it('misses a parallel line above the tangent', () => {
    expect(hitTest(extended, { x: 55, y: 35 }, context)).toBe(false)
  })
})

describe('trend angle', () => {
  it('is positive for a rising line and negative for a falling one', () => {
    expect(angleBetween({ x: 0, y: 100 }, { x: 100, y: 0 })).toBeCloseTo(45, 6)
    expect(angleBetween({ x: 0, y: 0 }, { x: 100, y: 100 })).toBeCloseTo(-45, 6)
  })

  it('reports horizontal and vertical lines', () => {
    expect(angleBetween({ x: 10, y: 50 }, { x: 90, y: 50 })).toBeCloseTo(0, 6)
    expect(angleBetween({ x: 10, y: 90 }, { x: 10, y: 10 })).toBeCloseTo(90, 6)
  })
})

describe('crosslines', () => {
  it('hits the horizontal arm anywhere along its price', () => {
    expect(hitTest(crossline, { x: 80, y: 50 }, context)).toBe(true)
  })

  it('hits the vertical arm anywhere along its time', () => {
    expect(hitTest(crossline, { x: 55, y: 80 }, context)).toBe(true)
  })

  it('misses away from both arms', () => {
    expect(hitTest(crossline, { x: 80, y: 80 }, context)).toBe(false)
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

  it('accepts a wider tolerance for a fingertip', () => {
    const near = { x: 5, y: 81 }
    expect(hitTestAnchor(trendline, near, context)).toBe(-1)
    expect(hitTestAnchor(trendline, near, context, 20)).toBe(0)
  })
})

describe('snapPrice', () => {
  const candle = { time: 0, open: 100, high: 110, low: 90, close: 104, volume: 1 }

  it('snaps to the nearest OHLC value', () => {
    expect(snapPrice(101, candle)).toBe(100)
    expect(snapPrice(109.6, candle)).toBe(110)
    expect(snapPrice(91, candle)).toBe(90)
    expect(snapPrice(103.9, candle)).toBe(104)
  })

  it('leaves an exact value alone', () => {
    expect(snapPrice(110, candle)).toBe(110)
  })

  it('honours a tolerance, so a weak magnet leaves distant prices alone', () => {
    expect(snapPrice(107, candle, 2)).toBe(107)
    expect(snapPrice(105, candle, 2)).toBe(104)
  })
})

describe('measureBetween', () => {
  it('reports the price move, percentage and bar span', () => {
    expect(measureBetween({ index: 4, price: 100 }, { index: 12, price: 125 })).toEqual({
      deltaPrice: 25,
      percent: 25,
      bars: 8,
    })
  })

  it('is direction-independent for the bar span and signed for price', () => {
    expect(measureBetween({ index: 12, price: 125 }, { index: 4, price: 100 })).toEqual({
      deltaPrice: -25,
      percent: -20,
      bars: 8,
    })
  })

  it('does not divide by zero when the start price is zero', () => {
    expect(measureBetween({ index: 0, price: 0 }, { index: 3, price: 10 }).percent).toBe(0)
  })
})

const HOUR = 60 * 60 * 1000
const BAR_START = Date.UTC(2026, 0, 1)

function bars(count: number, start = BAR_START): Candle[] {
  return Array.from({ length: count }, (_, index) => ({
    time: start + index * HOUR,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 1,
  }))
}

describe('drawing times', () => {
  const drawing = createDrawing(
    'trendline',
    [
      { index: 2, price: 10 },
      { index: 7, price: 20 },
    ],
    { id: 'timed', color: '#fff' },
  )

  it('stamps each anchor with the candle time under it', () => {
    const stamped = stampDrawingTimes(drawing, bars(10))
    expect(stamped.points[0]?.time).toBe(BAR_START + 2 * HOUR)
    expect(stamped.points[1]?.time).toBe(BAR_START + 7 * HOUR)
  })

  it('extrapolates times for anchors outside the loaded window', () => {
    const projected = createDrawing(
      'trendline',
      [
        { index: 12, price: 1 },
        { index: -2, price: 2 },
      ],
      { id: 'projected', color: '#fff' },
    )
    const stamped = stampDrawingTimes(projected, bars(10))
    expect(stamped.points[0]?.time).toBe(BAR_START + 12 * HOUR)
    expect(stamped.points[1]?.time).toBe(BAR_START - 2 * HOUR)
  })

  it('does not restamp an anchor that already has a time', () => {
    const timed = createDrawing(
      'trendline',
      [
        { index: 2, price: 1, time: 999 },
        { index: 7, price: 2, time: 888 },
      ],
      { id: 'timed', color: '#fff' },
    )
    const stamped = stampDrawingTimes(timed, bars(10))
    expect(stamped.points.map((point) => point.time)).toEqual([999, 888])
  })

  it('keeps anchor times through price-only moves and drops them on time moves', () => {
    const timed = createDrawing(
      'trendline',
      [
        { index: 2, price: 1, time: 999 },
        { index: 7, price: 2, time: 888 },
      ],
      { id: 'timed', color: '#fff' },
    )
    expect(translateDrawing(timed, 0, 5).points.map((point) => point.time)).toEqual([999, 888])
    expect(translateDrawing(timed, 1, 0).points[0]?.time).toBeUndefined()

    const nudged = moveAnchor(timed, 0, { index: 2, price: 3 })
    expect(nudged.points[0]?.time).toBe(999)
  })

  it('keeps anchors on their time when older history is prepended', () => {
    const stamped = stampDrawingTimes(drawing, bars(10))
    const expanded = bars(15, BAR_START - 5 * HOUR)
    const rebased = rebaseDrawings([stamped], expanded)
    expect(rebased[0]?.points[0]?.index).toBe(7)
    expect(rebased[0]?.points[1]?.index).toBe(12)
  })

  it('projects anchors off-screen when the window is shorter', () => {
    const stamped = stampDrawingTimes(drawing, bars(10))
    const tail = bars(3, BAR_START + 7 * HOUR)
    const rebased = rebaseDrawings([stamped], tail)
    // The first anchor predates the window; the second sits on its first bar.
    expect(rebased[0]?.points[0]?.index).toBeLessThan(0)
    expect(rebased[0]?.points[1]?.index).toBe(0)
  })

  it('stamps legacy anchors that have no time', () => {
    const widened = rebaseDrawings([drawing], bars(10))
    expect(widened[0]?.points[0]?.time).toBe(BAR_START + 2 * HOUR)
    expect(widened[0]?.points[1]?.time).toBe(BAR_START + 7 * HOUR)
  })

  it('stamps a legacy projected endpoint before history catches up', () => {
    const projected = createDrawing(
      'trendline',
      [
        { index: 2, price: 1 },
        { index: 12, price: 2 },
      ],
      { id: 'legacy-projected', color: '#fff' },
    )
    const stamped = rebaseDrawings([projected], bars(10))
    expect(stamped[0]?.points[1]?.time).toBe(BAR_START + 12 * HOUR)

    const expanded = rebaseDrawings(stamped, bars(20))
    expect(expanded[0]?.points[1]?.index).toBe(12)
  })
})
