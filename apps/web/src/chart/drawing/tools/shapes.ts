import { add, arc, bezier, distance, lerp, mid, sub } from '../geometry'
import type { Point, Shape, ToolDefinition } from '../types'
import { badge, label, line, one, three, two } from './shared'

const FILL_ALPHA = 0.14

const closed = (points: readonly Point[], color: string): Shape => ({
  type: 'path',
  points,
  closed: true,
  fill: color,
  alpha: FILL_ALPHA,
})

function stroke(name: string, points: 'free' | 'multi', build: ToolDefinition['shapes'], extra: Partial<ToolDefinition> = {}): ToolDefinition {
  return { label: name, points, shapes: build, ...extra }
}

/** A filled arrow head-and-shaft from tail to tip. */
function arrowOutline(tail: Point, tip: Point): Point[] {
  const length = distance(tail, tip) || 1
  const along = { x: (tip.x - tail.x) / length, y: (tip.y - tail.y) / length }
  const across = { x: -along.y, y: along.x }
  const at = (back: number, side: number): Point => ({
    x: tip.x - along.x * back + across.x * side,
    y: tip.y - along.y * back + across.y * side,
  })
  const head = Math.min(length * 0.45, 26)
  return [tail, at(head, head * 0.3), at(head, head * 0.7), tip, at(head, -head * 0.7), at(head, -head * 0.3)]
}

const marker = (name: string, direction: 1 | -1, color: string): ToolDefinition =>
  one(
    name,
    (a, _h, _env, drawing) => {
      const tail = { x: a.x, y: a.y + 34 * direction }
      return [
        { type: 'path', points: arrowOutline(tail, a), closed: true, fill: drawing.color, alpha: 1 },
        ...(drawing.text ? [label({ x: a.x, y: tail.y + 12 * direction }, drawing.text, { color: drawing.color })] : []),
      ]
    },
    { color, text: '' },
  )

/** Text placed at an anchor, optionally with a leader and a background. */
const note = (name: string, text: string, build: ToolDefinition['shapes'], points = 1): ToolDefinition => ({
  label: name,
  points,
  text,
  shapes: build,
})

export const shapeTools = {
  brush: stroke('Brush', 'free', (h) => [{ type: 'path', points: h }], { width: 2 }),
  highlighter: stroke(
    'Highlighter',
    'free',
    (h, _env, drawing) => [{ type: 'path', points: h, color: drawing.color, width: 16, alpha: 0.32 }],
    { color: '#ffd166' },
  ),
  'arrow-marker': two('Arrow marker', (a, b, _h, _env, drawing) => [
    { type: 'path', points: arrowOutline(a, b), closed: true, fill: drawing.color, alpha: 0.9 },
  ]),
  arrow: two('Arrow', (a, b) => [line(a, b, { arrow: true })]),
  'arrow-up': marker('Arrow mark up', 1, '#2ebd85'),
  'arrow-down': marker('Arrow mark down', -1, '#f6465d'),

  rectangle: two('Rectangle', (a, b, _h, _env, drawing) => [closed([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }], drawing.color)]),
  'rotated-rectangle': three('Rotated rectangle', (a, b, c, _h, _env, drawing) => {
    const edge = sub(b, a)
    const length = Math.hypot(edge.x, edge.y) || 1
    const normal = { x: -edge.y / length, y: edge.x / length }
    const height = (c.x - a.x) * normal.x + (c.y - a.y) * normal.y
    const offset = { x: normal.x * height, y: normal.y * height }
    return [closed([a, b, add(b, offset), add(a, offset)], drawing.color)]
  }),
  circle: two('Circle', (a, b, _h, _env, drawing) => [closed(arc(a, distance(a, b), distance(a, b)), drawing.color)]),
  ellipse: two('Ellipse', (a, b, _h, _env, drawing) => {
    const center = mid(a, b)
    return [closed(arc(center, Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2), drawing.color)]
  }),
  triangle: three('Triangle', (a, b, c, _h, _env, drawing) => [closed([a, b, c], drawing.color)]),
  path: stroke('Path', 'multi', (h) => {
    const last = h[h.length - 1]
    const previous = h[h.length - 2]
    return [{ type: 'path', points: h }, ...(last && previous ? [line(previous, last, { arrow: true })] : [])]
  }),
  polyline: stroke('Polyline', 'multi', (h, _env, drawing) => [
    h.length > 2 ? closed(h, drawing.color) : { type: 'path', points: h },
  ]),
  arc: three('Arc', (a, b, c) => {
    // The third anchor is the apex the curve passes through.
    const control = sub(lerp({ x: 0, y: 0 }, c, 2), mid(a, b))
    return [{ type: 'path', points: bezier(a, lerp(a, control, 2 / 3), lerp(b, control, 2 / 3), b) }]
  }),
  curve: three('Curve', (a, b, c) => [{ type: 'path', points: bezier(a, lerp(a, c, 2 / 3), lerp(b, c, 2 / 3), b) }]),
  'double-curve': {
    label: 'Double curve',
    points: 4,
    shapes: (h) => {
      const [a, b, c, d] = h
      if (a && b && c && d) return [{ type: 'path', points: bezier(a, c, d, b) }]
      return a && b ? [{ type: 'path', points: c ? bezier(a, c, c, b) : [a, b] }] : []
    },
  },

  text: note('Text', 'Text', (h, _env, drawing) =>
    h[0] ? [label(h[0], drawing.text || 'Text', { color: drawing.color, align: 'left', size: 14 })] : [],
  ),
  'anchored-text': note('Anchored text', 'Anchored text', (h, _env, drawing) =>
    h[0] ? [label(h[0], drawing.text || 'Text', { color: drawing.color, size: 16 })] : [],
  ),
  note: note('Note', 'Note', (h, _env, drawing) =>
    h[0]
      ? [
          { type: 'path', points: arc(h[0], 5, 5), closed: true, fill: drawing.color, alpha: 1 },
          label({ x: h[0].x + 10, y: h[0].y }, drawing.text || 'Note', { background: '#262c38', color: '#e6edf3', align: 'left' }),
        ]
      : [],
  ),
  'price-note': note(
    'Price note',
    '',
    (h, env, drawing) => {
      const [a, b] = h
      if (!a || !b) return []
      const text = `${env.formatPrice(a.price)}${drawing.text ? ` · ${drawing.text}` : ''}`
      return [line(a, b, { width: 1 }), badge(b, text, drawing.color)]
    },
    2,
  ),
  pin: note('Pin', 'Pin', (h, _env, drawing) => {
    const [a] = h
    if (!a) return []
    const head = { x: a.x, y: a.y - 22 }
    return [
      line(a, head, { width: 2 }),
      { type: 'path', points: arc(head, 7, 7), closed: true, fill: drawing.color, alpha: 1 },
      label({ x: head.x, y: head.y - 18 }, drawing.text ?? '', { background: '#262c38', color: '#e6edf3' }),
    ]
  }),
  callout: note(
    'Callout',
    'Callout',
    (h, _env, drawing) => {
      const [a, b] = h
      if (!a || !b) return []
      return [line(a, b, { arrow: false, width: 1.5 }), badge(b, drawing.text || 'Callout', drawing.color)]
    },
    2,
  ),
  comment: note('Comment', 'Comment', (h, _env, drawing) => {
    const [a] = h
    if (!a) return []
    return [
      { type: 'path', points: [a, { x: a.x + 6, y: a.y - 10 }, { x: a.x + 14, y: a.y - 10 }], closed: true, fill: drawing.color, alpha: 1 },
      label({ x: a.x + 6, y: a.y - 20 }, drawing.text || 'Comment', { background: drawing.color, color: '#ffffff', align: 'left' }),
    ]
  }),
  'price-label': one('Price label', (a, _h, env, drawing) => [
    { type: 'path', points: arc(a, 3, 3), closed: true, fill: drawing.color, alpha: 1 },
    line(a, { x: a.x + 14, y: a.y - 18 }, { width: 1 }),
    label({ x: a.x + 14, y: a.y - 26 }, env.formatPrice(a.price), { background: drawing.color, color: '#ffffff', align: 'left' }),
  ]),
  signpost: note('Signpost', 'Signpost', (h, env, drawing) => {
    const [a] = h
    if (!a) return []
    const candle = env.candles[Math.round(a.index)]
    const foot = { x: a.x, y: candle ? env.y(candle.high) - 6 : a.y + 30 }
    return [line(foot, a, { style: 'dotted', width: 1 }), badge(a, drawing.text || 'Signpost', drawing.color, 'bottom')]
  }),
  flag: one('Flag mark', (a, _h, _env, drawing) => [
    line(a, { x: a.x, y: a.y - 26 }, { width: 2 }),
    { type: 'path', points: [{ x: a.x, y: a.y - 26 }, { x: a.x + 18, y: a.y - 21 }, { x: a.x, y: a.y - 15 }], closed: true, fill: drawing.color, alpha: 1 },
  ]),
  emoji: note('Emoji', '🚀', (h, _env, drawing) => (h[0] ? [label(h[0], drawing.text || '🚀', { size: 28 })] : [])),
} satisfies Record<string, ToolDefinition>
