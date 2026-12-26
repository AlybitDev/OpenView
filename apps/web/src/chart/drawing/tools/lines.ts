import { linearRegression, regressionValue } from '../../regression'
import { add, distance, lerp, mid, sub } from '../geometry'
import type { Handle, Point, Shape, ToolDefinition, ToolEnv } from '../types'
import { badge, fill, label, line, one, three, two } from './shared'

export function moveText(a: Handle, b: Handle, env: ToolEnv): string {
  const delta = b.price - a.price
  const percent = a.price === 0 ? 0 : (delta / a.price) * 100
  const sign = delta >= 0 ? '+' : '−'
  return `${sign}${env.formatPrice(Math.abs(delta))} (${sign}${Math.abs(percent).toFixed(2)}%)`
}

const span = (ms: number): string => {
  const minutes = Math.round(Math.abs(ms) / 60_000)
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`
}

/** Two parallel rails and the tinted band between them. */
function channel(a: Point, b: Point, c: Point, d: Point, color: string): Shape[] {
  return [fill([a, b, d, c], color), line(a, b), line(c, d), line(mid(a, c), mid(b, d), { style: 'dashed', width: 1 })]
}

function fork(origin: Point, b: Handle, c: Handle, color: string): Shape[] {
  const target = mid(b, c)
  const direction = sub(target, origin)
  return [
    fill([b, add(b, scaleTo(direction)), add(c, scaleTo(direction)), c], color, 0.07),
    line(origin, target, { extend: 'b' }),
    line(b, add(b, direction), { extend: 'b' }),
    line(c, add(c, direction), { extend: 'b' }),
    line(b, c),
  ]
}

/** Long enough to leave any viewport; the canvas clip trims the fill. */
const scaleTo = (direction: Point): Point => {
  const length = Math.hypot(direction.x, direction.y) || 1
  return { x: (direction.x / length) * 8000, y: (direction.y / length) * 8000 }
}

const pitchfork = (name: string, origin: (a: Handle, b: Handle) => Point): ToolDefinition =>
  three(name, (a, b, c, _h, _env, drawing) => {
    const start = origin(a, b)
    return [line(a, b, { style: 'dashed', width: 1 }), ...fork(start, b, c, drawing.color)]
  })

export const lineTools = {
  trendline: two('Trend line', (a, b) => [line(a, b)]),
  ray: two('Ray', (a, b) => [line(a, b, { extend: 'b' })]),
  extended: two('Extended line', (a, b) => [line(a, b, { extend: 'both' })]),
  'info-line': two('Info line', (a, b, _h, env, drawing) => {
    const bars = Math.round(b.index - a.index)
    const times = [a, b].map((h) => env.candles[Math.round(h.index)]?.time)
    const duration = times[0] !== undefined && times[1] !== undefined ? `, ${span(times[1] - times[0])}` : ''
    return [
      line(a, b),
      badge(add(mid(a, b), { x: 0, y: -18 }), `${moveText(a, b, env)} · ${bars} bars${duration}`, drawing.color),
    ]
  }),
  angle: two('Trend angle', (a, b, _h, _env, drawing) => {
    const degrees = (Math.atan2(a.y - b.y, b.x - a.x) * 180) / Math.PI
    return [
      line(a, b),
      line(a, { x: a.x + Math.min(60, distance(a, b)), y: a.y }, { style: 'dashed', width: 1 }),
      label({ x: a.x + 44, y: a.y - (degrees >= 0 ? 10 : -10) }, `${degrees.toFixed(1)}°`, { color: drawing.color, align: 'left' }),
    ]
  }),
  horizontal: one('Horizontal line', (a, _h, env, drawing) => [
    line(a, { x: a.x + 1, y: a.y }, { extend: 'both' }),
    badge({ x: env.plot.x + env.plot.width - 40, y: a.y }, env.formatPrice(a.price), drawing.color),
  ]),
  'horizontal-ray': one('Horizontal ray', (a, _h, env, drawing) => [
    line(a, { x: a.x + 1, y: a.y }, { extend: 'b' }),
    badge({ x: env.plot.x + env.plot.width - 40, y: a.y }, env.formatPrice(a.price), drawing.color),
  ]),
  vertical: one('Vertical line', (a) => [line(a, { x: a.x, y: a.y + 1 }, { extend: 'both' })]),
  crossline: one('Crossline', (a) => [
    line(a, { x: a.x + 1, y: a.y }, { extend: 'both' }),
    line(a, { x: a.x, y: a.y + 1 }, { extend: 'both' }),
  ]),

  'parallel-channel': three('Parallel channel', (a, b, c, _h, _env, drawing) => {
    const slope = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x)
    const offset = c.y - (a.y + slope * (c.x - a.x))
    return channel(a, b, { x: a.x, y: a.y + offset }, { x: b.x, y: b.y + offset }, drawing.color)
  }),
  'flat-top-bottom': three('Flat top/bottom', (a, b, c, _h, _env, drawing) =>
    channel(a, b, { x: a.x, y: c.y }, { x: b.x, y: c.y }, drawing.color),
  ),
  'disjoint-channel': three('Disjoint channel', (a, b, c, handles, _env, drawing) => {
    // Channels saved by earlier versions carry a fourth anchor: a parallel
    // second rail from the third one to the fourth one's time.
    const end = handles[3]
    if (end) {
      const slope = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x)
      return channel(a, b, c, { x: end.x, y: c.y + slope * (end.x - c.x) }, drawing.color)
    }
    // Otherwise the second rail mirrors the first one's slope.
    return channel(a, b, { x: a.x, y: c.y }, { x: b.x, y: c.y - (b.y - a.y) }, drawing.color)
  }),
  'regression-trend': two('Regression trend', (a, b, _h, env, drawing) => {
    const from = Math.max(0, Math.round(Math.min(a.index, b.index)))
    const to = Math.min(env.candles.length - 1, Math.round(Math.max(a.index, b.index)))
    const samples = env.candles.slice(from, Math.max(0, to + 1)).map((candle, i) => ({ index: from + i, price: candle.close }))
    const fit = linearRegression(samples)
    if (!fit) return [line(a, b)]
    const at = (index: number, shift: number): Point => ({ x: env.x(index), y: env.y(regressionValue(fit, index) + shift) })
    const band = fit.deviation * 2
    return [
      fill([at(from, band), at(to, band), at(to, -band), at(from, -band)], drawing.color),
      line(at(from, band), at(to, band)),
      line(at(from, -band), at(to, -band)),
      line(at(from, 0), at(to, 0), { style: 'dashed' }),
    ]
  }),

  pitchfork: pitchfork('Pitchfork', (a) => a),
  'schiff-pitchfork': pitchfork('Schiff pitchfork', (a, b) => ({ x: a.x, y: (a.y + b.y) / 2 })),
  'modified-schiff-pitchfork': pitchfork('Modified Schiff pitchfork', (a, b) => mid(a, b)),
  'inside-pitchfork': three('Inside pitchfork', (a, b, c, _h, _env, drawing) => {
    const start = mid(a, b)
    const direction = sub(c, start)
    const target = mid(b, c)
    return [
      line(a, b, { style: 'dashed', width: 1 }),
      line(b, c),
      line(target, add(target, direction), { extend: 'b' }),
      line(b, add(b, direction), { extend: 'b' }),
      line(c, add(c, direction), { extend: 'b' }),
      fill([b, add(b, scaleTo(direction)), add(c, scaleTo(direction)), c], drawing.color, 0.07),
      line(start, lerp(start, c, 1), { style: 'dotted', width: 1 }),
    ]
  }),
} satisfies Record<string, ToolDefinition>
