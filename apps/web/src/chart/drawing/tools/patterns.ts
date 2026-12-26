import { mid } from '../geometry'
import type { Handle, Shape, ToolDefinition } from '../types'
import { badge, fill, label, levelColor, line } from './shared'

/** A labelled zig-zag: each leg appears as soon as its anchor is placed. */
function wave(name: string, names: readonly string[], decorate?: (h: readonly Handle[], color: string) => Shape[]): ToolDefinition {
  return {
    label: name,
    points: names.length,
    shapes: (handles, _env, drawing) => {
      const shapes: Shape[] = handles.length > 1 ? [{ type: 'path', points: handles }] : []
      if (decorate) shapes.push(...decorate(handles, drawing.color))
      handles.forEach((handle, i) => {
        const text = names[i]
        if (!text) return
        // Labels sit outside the swing: above a high, below a low.
        const neighbour = handles[i - 1] ?? handles[i + 1]
        const high = neighbour ? handle.y < neighbour.y : true
        shapes.push(badge({ x: handle.x, y: handle.y + (high ? -15 : 15) }, text, drawing.color))
      })
      return shapes
    },
  }
}

/** Ratio of the leg b→c against the leg a→b, drawn on the connector a→c. */
function ratio(h: readonly Handle[], from: number, turn: number, to: number, color: string): Shape[] {
  const a = h[from]
  const b = h[turn]
  const c = h[to]
  if (!a || !b || !c || a.price === b.price) return []
  const value = Math.abs((c.price - b.price) / (b.price - a.price))
  const start = to - from === 2 ? a : b
  return [
    line(start, c, { style: 'dotted', width: 1 }),
    label(mid(start, c), value.toFixed(3), { background: color, color: '#ffffff' }),
  ]
}

const wing = (h: readonly Handle[], points: number[], color: string): Shape[] => {
  const corners = points.map((i) => h[i]).filter((p): p is Handle => p !== undefined)
  return corners.length === points.length ? [fill(corners, color)] : []
}

const harmonic = (name: string) =>
  wave(name, ['X', 'A', 'B', 'C', 'D'], (h, color) => [
    ...wing(h, [0, 1, 2], color),
    ...wing(h, [2, 3, 4], color),
    ...ratio(h, 0, 1, 2, color),
    ...ratio(h, 1, 2, 3, color),
    ...ratio(h, 2, 3, 4, color),
    ...ratio(h, 0, 1, 4, color),
  ])

function cycle(name: string, build: ToolDefinition['shapes']): ToolDefinition {
  return { label: name, points: 2, shapes: build }
}

export const patternTools = {
  xabcd: harmonic('XABCD pattern'),
  cypher: harmonic('Cypher pattern'),
  abcd: wave('ABCD pattern', ['A', 'B', 'C', 'D'], (h, color) => [...ratio(h, 0, 1, 2, color), ...ratio(h, 1, 2, 3, color)]),
  'triangle-pattern': wave('Triangle pattern', ['A', 'B', 'C', 'D'], (h, color) => {
    const [a, b, c, d] = h
    if (!a || !b || !c || !d) return wing(h, [0, 1, 2], color)
    return [fill([a, b, d, c], color), line(a, c, { extend: 'b', width: 1 }), line(b, d, { extend: 'b', width: 1 })]
  }),
  'head-shoulders': wave('Head and shoulders', ['', 'Left shoulder', '', 'Head', '', 'Right shoulder', ''], (h, color) => {
    const [, , low1, , low2] = h
    return [
      ...wing(h, [0, 1, 2], color),
      ...wing(h, [2, 3, 4], color),
      ...wing(h, [4, 5, 6], color),
      ...(low1 && low2 ? [line(low1, low2, { extend: 'both', style: 'dashed', width: 1 })] : []),
    ]
  }),
  'three-drives': wave('Three drives pattern', ['', '1', 'A', '2', 'B', '3', ''], (h, color) => [
    ...ratio(h, 1, 2, 3, color),
    ...ratio(h, 3, 4, 5, color),
  ]),
  'elliott-impulse': wave('Elliott impulse wave (1-2-3-4-5)', ['0', '1', '2', '3', '4', '5']),
  'elliott-correction': wave('Elliott correction wave (A-B-C)', ['0', 'A', 'B', 'C']),
  'elliott-triangle': wave('Elliott triangle wave (A-B-C-D-E)', ['0', 'A', 'B', 'C', 'D', 'E']),
  'elliott-double': wave('Elliott double combo wave (W-X-Y)', ['0', 'W', 'X', 'Y']),
  'elliott-triple': wave('Elliott triple combo wave (W-X-Y-X-Z)', ['0', 'W', 'X', 'Y', 'X', 'Z']),

  'cyclic-lines': cycle('Cyclic lines', (h, env) => {
    const [a, b] = h
    if (!a || !b) return []
    const step = b.x - a.x
    if (Math.abs(step) < 4) return [line(a, b)]
    const shapes: Shape[] = []
    const right = env.plot.x + env.plot.width
    // Skip the repetitions that panned off the side the lines start from.
    const behind = step > 0 ? env.plot.x - a.x : a.x - right
    const start = a.x + Math.max(0, Math.ceil(behind / Math.abs(step))) * step
    for (let x = start; x >= env.plot.x && x <= right; x += step) {
      shapes.push(line({ x, y: env.plot.y }, { x, y: env.plot.y + env.plot.height }, { width: 1 }))
    }
    return shapes
  }),
  'time-cycles': cycle('Time cycles', (h, env) => {
    const [a, b] = h
    if (!a || !b) return []
    const width = Math.abs(b.x - a.x)
    if (width < 4) return [line(a, b)]
    const shapes: Shape[] = []
    const start = a.x - Math.ceil((a.x - env.plot.x) / width) * width
    for (let x = start, i = 0; x < env.plot.x + env.plot.width; x += width, i += 1) {
      const points = Array.from({ length: 33 }, (_, k) => ({
        x: x + (width * k) / 32,
        y: a.y - Math.sin((Math.PI * k) / 32) * (width / 2),
      }))
      shapes.push({ type: 'path', points, color: levelColor(5), width: 1.5, fill: levelColor(5), alpha: 0.08 })
    }
    return shapes
  }),
  'sine-line': cycle('Sine line', (h, env) => {
    const [a, b] = h
    if (!a || !b) return []
    const half = b.x - a.x
    if (Math.abs(half) < 4) return [line(a, b)]
    const amplitude = (a.y - b.y) / 2
    const middle = (a.y + b.y) / 2
    const points = []
    for (let x = env.plot.x; x <= env.plot.x + env.plot.width; x += 3) {
      points.push({ x, y: middle + amplitude * Math.cos((Math.PI * (x - a.x)) / half) })
    }
    return [{ type: 'path', points }]
  }),
} satisfies Record<string, ToolDefinition>
