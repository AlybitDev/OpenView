import { add, arc, distance, lerp, scale, sub } from '../geometry'
import type { Point, Shape, ToolDefinition } from '../types'
import { fill, label, levelColor, line, three, two } from './shared'
import type { Drawing } from '../types'

const RETRACEMENT = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618]
const RATIOS = [0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618]
const CHANNEL = [0, ...RATIOS]
const WEDGE = RATIOS.filter((ratio) => ratio <= 1)
const TIMES = [0, 0.382, 0.618, 1, 1.382, 1.618, 2, 2.618]
const FAN = [0.25, 0.382, 0.5, 0.618, 0.75, 1]
const ARCS = [0.382, 0.5, 0.618, 1]
const SEQUENCE = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89]
const GANN = [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1]
const GANN_FAN: [number, string][] = [
  [8, '8×1'], [4, '4×1'], [3, '3×1'], [2, '2×1'], [1, '1×1'], [1 / 2, '1×2'], [1 / 3, '1×3'], [1 / 4, '1×4'], [1 / 8, '1×8'],
]

type Level = readonly [ratio: number, color: string]

/**
 * The ratios to draw with their colours. A level keeps its colour when others
 * are switched off, and added ones take the colours after the tool's own.
 */
function shown(drawing: Drawing, defaults: readonly number[], offset = 0): Level[] {
  return (drawing.levels ?? defaults).map((ratio) => {
    const at = defaults.indexOf(ratio)
    // An added level takes its colour from its value, whatever else is shown.
    return [ratio, levelColor((at >= 0 ? at : defaults.length + Math.round(Math.abs(ratio) * 1000)) + offset)]
  })
}

/** A tool whose ratios can be changed. */
const levelled = (defaults: readonly number[], tool: ToolDefinition): ToolDefinition => ({ ...tool, levels: defaults })

/** Horizontal price levels between two x positions, with tinted bands. */
function levels(x1: number, x2: number, ratios: readonly Level[], yOf: (ratio: number) => number, textOf: (ratio: number) => string): Shape[] {
  const shapes: Shape[] = []
  let previous: number | null = null
  ratios.forEach(([ratio, color]) => {
    const y = yOf(ratio)
    if (previous !== null) {
      shapes.push(fill([{ x: x1, y: previous }, { x: x2, y: previous }, { x: x2, y }, { x: x1, y }], color, 0.09))
    }
    shapes.push(line({ x: x1, y }, { x: x2, y }, { color, width: 1 }))
    shapes.push(label({ x: x1 - 6, y }, textOf(ratio), { color, align: 'right' }))
    previous = y
  })
  return shapes
}

/** Vertical lines at the given bar offsets, scaled by the anchors' width. */
function timeLines(origin: number, unit: number, ratios: readonly Level[], top: number, height: number): Shape[] {
  return ratios.flatMap(([ratio, color]) => {
    const x = origin + unit * ratio
    return [
      line({ x, y: top }, { x, y: top + height }, { color, width: 1 }),
      label({ x: x + 4, y: top + height - 8 }, String(ratio), { color, align: 'left' }),
    ]
  })
}

/** Rays from `origin` through points splitting the far edges of the anchor box. */
function fan(a: Point, b: Point, ratios: readonly Level[]): Shape[] {
  return ratios.flatMap(([ratio, color]) => {
    const onPrice = { x: b.x, y: a.y + (b.y - a.y) * ratio }
    const onTime = { x: a.x + (b.x - a.x) * ratio, y: b.y }
    return [
      line(a, onPrice, { extend: 'b', color, width: 1 }),
      label(onPrice, String(ratio), { color, align: 'left' }),
      ...(ratio === 1 ? [] : [line(a, onTime, { extend: 'b', color, width: 1 })]),
    ]
  })
}

function gannGrid(a: Point, b: Point, color: string, ratios: readonly Level[]): Shape[] {
  const shapes: Shape[] = [fill([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], color, 0.05)]
  ratios.forEach(([ratio, tint]) => {
    const x = a.x + (b.x - a.x) * ratio
    const y = a.y + (b.y - a.y) * ratio
    shapes.push(line({ x: a.x, y }, { x: b.x, y }, { color: tint, width: 1 }))
    shapes.push(line({ x, y: a.y }, { x, y: b.y }, { color: tint, width: 1 }))
    shapes.push(label({ x: a.x - 4, y }, String(ratio), { color: tint, align: 'right' }))
  })
  return shapes
}

function gannSquare(a: Point, b: Point, color: string, ratios: readonly Level[]): Shape[] {
  const size = sub(b, a)
  const quarter = (ratio: number): Point[] =>
    arc(a, Math.abs(size.x) * ratio, Math.abs(size.y) * ratio, 0, Math.PI / 2, 0, 32).map((p) => ({
      x: a.x + (p.x - a.x) * Math.sign(size.x || 1),
      y: a.y + (p.y - a.y) * Math.sign(size.y || 1),
    }))
  return [
    ...gannGrid(a, b, color, ratios),
    line(a, b, { width: 1 }),
    line(a, { x: b.x, y: a.y + size.y / 2 }, { width: 1, style: 'dotted' }),
    line(a, { x: a.x + size.x / 2, y: b.y }, { width: 1, style: 'dotted' }),
    ...[0.25, 0.5, 0.75, 1].map((ratio, i): Shape => ({ type: 'path', points: quarter(ratio), color: levelColor(i + 1), width: 1 })),
  ]
}

export const fibTools = {
  fibonacci: levelled(RETRACEMENT, two('Fib retracement', (a, b, _h, env, drawing) => [
    line(a, b, { style: 'dashed', width: 1 }),
    // 0 sits on the end of the move and 1 on its start, as traders read it.
    ...levels(
      Math.min(a.x, b.x),
      Math.max(a.x, b.x),
      shown(drawing, RETRACEMENT),
      (ratio) => env.y(b.price + (a.price - b.price) * ratio),
      (ratio) => `${ratio} (${env.formatPrice(b.price + (a.price - b.price) * ratio)})`,
    ),
  ])),
  'fib-extension': levelled(RETRACEMENT, three('Trend-based fib extension', (a, b, c, _h, env, drawing) => [
    line(a, b, { style: 'dashed', width: 1 }),
    line(b, c, { style: 'dashed', width: 1 }),
    ...levels(
      Math.min(b.x, c.x),
      Math.max(b.x, c.x) + Math.abs(b.x - a.x),
      shown(drawing, RETRACEMENT),
      (ratio) => env.y(c.price + (b.price - a.price) * ratio),
      (ratio) => `${ratio} (${env.formatPrice(c.price + (b.price - a.price) * ratio)})`,
    ),
  ])),
  'fib-channel': levelled(CHANNEL, three('Fib channel', (a, b, c, _h, _env, drawing) => {
    const slope = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x)
    const offset = c.y - (a.y + slope * (c.x - a.x))
    return shown(drawing, CHANNEL).flatMap(([ratio, color]) => {
      const shift = { x: 0, y: offset * ratio }
      return [
        line(add(a, shift), add(b, shift), { color, width: 1 }),
        label(add(a, { x: -6, y: shift.y }), String(ratio), { color, align: 'right' }),
      ]
    })
  })),
  'fib-time-zone': levelled(SEQUENCE, two('Fib time zone', (a, b, _h, env, drawing) => [
    line(a, b, { style: 'dashed', width: 1 }),
    ...timeLines(a.x, b.x - a.x, shown(drawing, SEQUENCE), env.plot.y, env.plot.height),
  ])),
  'fib-time': levelled(TIMES, three('Trend-based fib time', (a, b, c, _h, env, drawing) => [
    line(a, b, { style: 'dashed', width: 1 }),
    line(b, c, { style: 'dashed', width: 1 }),
    ...timeLines(c.x, b.x - a.x, shown(drawing, TIMES), env.plot.y, env.plot.height),
  ])),
  'fib-fan': levelled(FAN, two('Fib speed resistance fan', (a, b, _h, _env, drawing) => fan(a, b, shown(drawing, FAN)))),
  'fib-circles': levelled(RATIOS, two('Fib circles', (a, b, _h, _env, drawing) => {
    const radius = distance(a, b)
    return [
      line(a, b, { style: 'dashed', width: 1 }),
      ...shown(drawing, RATIOS).flatMap(([ratio, color]): Shape[] => [
        { type: 'path', points: arc(a, radius * ratio, radius * ratio), color, width: 1 },
        label({ x: a.x, y: a.y - radius * ratio }, String(ratio), { color }),
      ]),
    ]
  })),
  'fib-arcs': levelled(ARCS, two('Fib speed resistance arcs', (a, b, _h, _env, drawing) => {
    const radius = distance(a, b)
    const start = b.y < a.y ? Math.PI : 0
    return [
      line(a, b, { style: 'dashed', width: 1 }),
      ...shown(drawing, ARCS, 1).map(([ratio, color]): Shape => ({
        type: 'path',
        points: arc(a, radius * ratio, radius * ratio, start, start + Math.PI),
        color,
        width: 1,
      })),
    ]
  })),
  'fib-spiral': two('Fib spiral', (a, b) => {
    const radius = distance(a, b) || 1
    const base = Math.atan2(b.y - a.y, b.x - a.x)
    // A golden spiral grows by the golden ratio every quarter turn.
    const growth = Math.log(1.618033988749895) / (Math.PI / 2)
    const points = Array.from({ length: 320 }, (_, i) => {
      const angle = -Math.PI * 4 + (i / 319) * Math.PI * 8
      const r = radius * Math.exp(growth * angle)
      return { x: a.x + Math.cos(base + angle) * r, y: a.y + Math.sin(base + angle) * r }
    })
    return [line(a, b, { extend: 'b', width: 1 }), { type: 'path', points }]
  }),
  'fib-wedge': levelled(WEDGE, three('Fib wedge', (a, b, c, _h, _env, drawing) => {
    const radius = distance(a, b)
    const first = Math.atan2(b.y - a.y, b.x - a.x)
    let sweep = Math.atan2(c.y - a.y, c.x - a.x) - first
    sweep = Math.atan2(Math.sin(sweep), Math.cos(sweep))
    const edge = (angle: number): Point => ({ x: a.x + Math.cos(angle) * radius, y: a.y + Math.sin(angle) * radius })
    return [
      line(a, edge(first)),
      line(a, edge(first + sweep)),
      ...shown(drawing, WEDGE).flatMap(([ratio, color]): Shape[] => [
        { type: 'path', points: arc(a, radius * ratio, radius * ratio, first, first + sweep), color, width: 1 },
        label(lerp(a, edge(first), ratio), String(ratio), { color }),
      ]),
    ]
  })),
  pitchfan: levelled(GANN, three('Pitchfan', (a, b, c, _h, _env, drawing) => [
    line(b, c),
    ...shown(drawing, GANN).map(([ratio, color]) => line(a, lerp(b, c, ratio), { extend: 'b', color, width: 1 })),
  ])),
  'gann-box': levelled(GANN, two('Gann box', (a, b, _h, _env, drawing) => gannGrid(a, b, drawing.color, shown(drawing, GANN)))),
  'gann-square': levelled(GANN, two('Gann square', (a, b, _h, _env, drawing) => gannSquare(a, b, drawing.color, shown(drawing, GANN)))),
  'gann-square-fixed': levelled(GANN, two('Gann square fixed', (a, b, _h, _env, drawing) => {
    const side = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
    const corner = add(a, scale({ x: Math.sign(b.x - a.x || 1), y: Math.sign(b.y - a.y || 1) }, side))
    return gannSquare(a, corner, drawing.color, shown(drawing, GANN))
  })),
  'gann-fan': two('Gann fan', (a, b) =>
    GANN_FAN.flatMap(([ratio, name], i) => {
      const target = { x: b.x, y: a.y + (b.y - a.y) * ratio }
      const shown = ratio > 1 ? lerp(a, target, 1 / ratio) : target
      return [line(a, target, { extend: 'b', color: levelColor(i), width: 1 }), label(shown, name, { color: levelColor(i) })]
    }),
  ),
} satisfies Record<string, ToolDefinition>
