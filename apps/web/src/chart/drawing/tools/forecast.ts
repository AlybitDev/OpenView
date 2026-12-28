import { clamp } from '../../scales'
import { add, arc, distance, lerp, mid } from '../geometry'
import type { Handle, Point, Shape, ToolDefinition, ToolEnv } from '../types'
import { moveText } from './lines'
import { badge, fill, label, line, one, span, three, two } from './shared'

const PROFIT = '#26a69a'
const LOSS = '#ef5350'
const PROFILE_ROWS = 24

/**
 * Anchors: [entry, target, stop, right edge]. One click places a 2:1 trade sized
 * to the visible price range; every level is then draggable on its own.
 */
function position(name: string, direction: 1 | -1): ToolDefinition {
  return {
    label: name,
    points: 1,
    complete: ([entry], env) => {
      if (!entry) return []
      const risk = Math.abs(env.price(env.plot.y) - env.price(env.plot.y + env.plot.height)) * 0.08
      const right = Math.round(env.index(entry.x + env.plot.width * 0.28))
      return [
        entry,
        { index: right, price: entry.price + risk * 2 * direction },
        { index: right, price: entry.price - risk * direction },
        { index: right, price: entry.price },
      ]
    },
    shapes: (handles, env) => {
      const [entry, target, stop, edge] = handles
      if (!entry || !target || !stop || !edge) return []
      const left = entry.x
      const right = edge.x
      const box = (y: number): Point[] => [{ x: left, y: entry.y }, { x: right, y: entry.y }, { x: right, y }, { x: left, y }]
      const reward = Math.abs(target.price - entry.price)
      const risk = Math.abs(entry.price - stop.price)
      const percent = (value: number) => ((value / (entry.price || 1)) * 100).toFixed(2)
      const center = (left + right) / 2
      return [
        fill(box(target.y), PROFIT, 0.2),
        fill(box(stop.y), LOSS, 0.2),
        line({ x: left, y: entry.y }, { x: right, y: entry.y }, { color: '#787b86', width: 1.5 }),
        line({ x: left, y: target.y }, { x: right, y: target.y }, { color: PROFIT, width: 1 }),
        line({ x: left, y: stop.y }, { x: right, y: stop.y }, { color: LOSS, width: 1 }),
        badge({ x: center, y: target.y }, `Target ${env.formatPrice(target.price)} (${percent(reward)}%)`, PROFIT),
        badge({ x: center, y: entry.y }, `Entry ${env.formatPrice(entry.price)} · R:R ${risk === 0 ? '—' : (reward / risk).toFixed(2)}`, '#4b5366'),
        badge({ x: center, y: stop.y }, `Stop ${env.formatPrice(stop.price)} (${percent(risk)}%)`, LOSS),
      ]
    },
  }
}

function range(a: Handle, b: Handle, env: ToolEnv, color: string, price: boolean, time: boolean): Shape[] {
  const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]
  const shapes: Shape[] = [fill(corners, color, 0.14)]
  const texts: string[] = []
  const center = mid(a, b)
  if (price) {
    shapes.push(line({ x: a.x, y: a.y }, { x: b.x, y: a.y }, { width: 1 }))
    shapes.push(line({ x: a.x, y: b.y }, { x: b.x, y: b.y }, { width: 1 }))
    shapes.push(line({ x: center.x, y: a.y }, { x: center.x, y: b.y }, { arrow: true, width: 1 }))
    texts.push(moveText(a, b, env))
  }
  if (time) {
    shapes.push(line({ x: a.x, y: a.y }, { x: a.x, y: b.y }, { width: 1 }))
    shapes.push(line({ x: b.x, y: a.y }, { x: b.x, y: b.y }, { width: 1 }))
    shapes.push(line({ x: a.x, y: center.y }, { x: b.x, y: center.y }, { arrow: true, width: 1 }))
    let volume = 0
    // Only loaded bars have volume; an anchor may sit arbitrarily far away.
    const last = Math.min(env.candles.length - 1, Math.round(Math.max(a.index, b.index)))
    for (let i = Math.max(0, Math.round(Math.min(a.index, b.index))); i <= last; i += 1) {
      volume += env.candles[i]?.volume ?? 0
    }
    const times = [a, b].map((handle) => env.candles[Math.round(handle.index)]?.time)
    const length = times[0] !== undefined && times[1] !== undefined ? `, ${span(times[1] - times[0])}` : ''
    texts.push(`${Math.round(b.index - a.index)} bars${length} · vol ${Intl.NumberFormat('en', { notation: 'compact' }).format(volume)}`)
  }
  // Beyond the end point, so the label never covers where the range began.
  const beyond = price && b.y < a.y ? b.y - 16 : Math.max(a.y, b.y) + 16
  // Near an edge it stays inside the plot, where it can still be read.
  const y = clamp(beyond, env.plot.y + 10, env.plot.y + env.plot.height - 10)
  shapes.push(badge({ x: center.x, y }, texts.join(' · '), color))
  return shapes
}

/** Candles from `from` to `to`, re-drawn starting at a target anchor. */
function ghost(a: Handle, b: Handle, at: Handle, env: ToolEnv, alpha: number): Shape[] {
  const from = Math.max(0, Math.round(Math.min(a.index, b.index)))
  const to = Math.min(env.candles.length - 1, Math.round(Math.max(a.index, b.index)))
  const first = env.candles[from]
  if (!first) return []
  const shift = at.price - first.open
  const slot = env.x(1) - env.x(0)
  return env.candles.slice(from, to + 1).flatMap((candle, i): Shape[] => {
    const x = at.x + i * slot
    const color = candle.close >= candle.open ? PROFIT : LOSS
    const top = env.y(Math.max(candle.open, candle.close) + shift)
    const bottom = env.y(Math.min(candle.open, candle.close) + shift)
    const half = Math.max(0.5, slot * 0.35)
    return [
      line({ x, y: env.y(candle.high + shift) }, { x, y: env.y(candle.low + shift) }, { color, width: 1 }),
      fill([{ x: x - half, y: top }, { x: x + half, y: top }, { x: x + half, y: bottom + 1 }, { x: x - half, y: bottom + 1 }], color, alpha),
    ]
  })
}

function volumeProfile(from: number, to: number, env: ToolEnv): Shape[] {
  // A negative end would make slice count from the back of the series.
  const candles = env.candles.slice(Math.max(0, from), Math.max(0, to + 1))
  if (candles.length === 0) return []
  const low = candles.reduce((value, c) => Math.min(value, c.low), Infinity)
  const high = candles.reduce((value, c) => Math.max(value, c.high), -Infinity)
  const size = (high - low) / PROFILE_ROWS || 1
  const up = new Array<number>(PROFILE_ROWS).fill(0)
  const down = new Array<number>(PROFILE_ROWS).fill(0)
  for (const candle of candles) {
    const first = Math.min(PROFILE_ROWS - 1, Math.floor((candle.low - low) / size))
    const last = Math.min(PROFILE_ROWS - 1, Math.floor((candle.high - low) / size))
    const share = candle.volume / (last - first + 1)
    const bucket = candle.close >= candle.open ? up : down
    for (let row = first; row <= last; row += 1) bucket[row] = (bucket[row] ?? 0) + share
  }
  const totals = up.map((value, row) => value + (down[row] ?? 0))
  const max = Math.max(...totals) || 1
  const left = env.x(Math.max(0, from))
  const width = Math.max(40, (env.x(to) - left) * 0.6)
  const poc = totals.indexOf(Math.max(...totals))
  return totals.flatMap((total, row): Shape[] => {
    const top = env.y(low + size * (row + 1)) + 1
    const bottom = env.y(low + size * row)
    const bar = (start: number, length: number, color: string): Shape =>
      fill([{ x: start, y: top }, { x: start + length, y: top }, { x: start + length, y: bottom }, { x: start, y: bottom }], color, 0.4)
    const upWidth = ((up[row] ?? 0) / max) * width
    const shapes = [bar(left, upWidth, PROFIT), bar(left + upWidth, (total / max) * width - upWidth, LOSS)]
    if (row === poc) {
      const y = (top + bottom) / 2
      shapes.push(line({ x: left, y }, { x: env.x(to), y }, { color: '#ffd166', width: 1 }))
    }
    return shapes
  })
}

export const forecastTools = {
  'long-position': position('Long position', 1),
  'short-position': position('Short position', -1),
  forecast: two('Position forecast', (a, b, _h, env, drawing) => [
    line(a, b, { arrow: true }),
    badge({ x: a.x, y: a.y + 16 }, env.formatPrice(a.price), '#4b5366'),
    badge({ x: b.x, y: b.y - 16 }, `${env.formatPrice(b.price)} · ${moveText(a, b, env)}`, drawing.color),
  ]),
  'bars-pattern': three('Bars pattern', (a, b, c, _h, env) => [line(a, b, { style: 'dotted', width: 1 }), ...ghost(a, b, c, env, 0.55)]),
  'ghost-feed': {
    label: 'Ghost feed',
    points: 'multi',
    shapes: (handles, env) => {
      const shapes: Shape[] = []
      const slot = env.x(1) - env.x(0)
      // Synthetic bars walk the clicked path, with a fixed wobble so they read as candles.
      handles.slice(1).forEach((end, i) => {
        const start = handles[i]
        if (!start) return
        const bars = Math.max(1, Math.round(Math.abs(end.index - start.index)))
        // A long leg on a short timeframe spans huge bar counts: build only what shows.
        const run = end.x - start.x
        const toStep = (x: number) => (run === 0 ? 0 : ((x - start.x) / run) * bars)
        const edges = [toStep(env.plot.x), toStep(env.plot.x + env.plot.width)].sort((p, q) => p - q)
        const first = run === 0 ? 0 : Math.max(0, Math.floor(edges[0] ?? 0))
        const last = run === 0 ? 1 : Math.min(bars, Math.ceil(edges[1] ?? bars))
        // Sub-pixel bars are merged.
        const stride = Math.max(1, Math.floor((last - first) / env.plot.width))
        for (let k = first; k < last; k += stride) {
          const open = lerp(start, end, k / bars)
          const close = lerp(start, end, Math.min(bars, k + stride) / bars)
          const x = open.x + (Math.sign(end.x - start.x) * slot) / 2
          const wick = 5 + ((k * 7) % 9)
          const color = close.y <= open.y ? PROFIT : LOSS
          const half = Math.max(1, slot * 0.3)
          shapes.push(line({ x, y: Math.min(open.y, close.y) - wick }, { x, y: Math.max(open.y, close.y) + wick }, { color, width: 1 }))
          shapes.push(fill([{ x: x - half, y: open.y }, { x: x + half, y: open.y }, { x: x + half, y: close.y }, { x: x - half, y: close.y }], color, 0.45))
        }
      })
      return shapes
    },
  },
  sector: three('Sector', (a, b, c, _h, _env, drawing) => {
    const radius = distance(a, b)
    const first = Math.atan2(b.y - a.y, b.x - a.x)
    let sweep = Math.atan2(c.y - a.y, c.x - a.x) - first
    sweep = Math.atan2(Math.sin(sweep), Math.cos(sweep))
    const rim = arc(a, radius, radius, first, first + sweep)
    return [{ type: 'path', points: [a, ...rim], closed: true, fill: drawing.color, alpha: 0.14 }]
  }),

  'anchored-vwap': one('Anchored VWAP', (a, _h, env, drawing) => {
    let traded = 0
    let volume = 0
    const points: Point[] = []
    for (let i = Math.max(0, Math.round(a.index)); i < env.candles.length; i += 1) {
      const candle = env.candles[i]
      if (!candle) continue
      traded += ((candle.high + candle.low + candle.close) / 3) * candle.volume
      volume += candle.volume
      if (volume > 0) points.push({ x: env.x(i), y: env.y(traded / volume) })
    }
    return [{ type: 'path', points }, label(add(points[0] ?? a, { x: -4, y: 0 }), 'VWAP', { color: drawing.color, align: 'right' })]
  }),
  'fixed-volume-profile': two('Fixed range volume profile', (a, b, _h, env) => [
    line({ x: a.x, y: env.plot.y }, { x: a.x, y: env.plot.y + env.plot.height }, { style: 'dotted', width: 1 }),
    line({ x: b.x, y: env.plot.y }, { x: b.x, y: env.plot.y + env.plot.height }, { style: 'dotted', width: 1 }),
    ...volumeProfile(Math.round(Math.min(a.index, b.index)), Math.round(Math.max(a.index, b.index)), env),
  ]),
  'anchored-volume-profile': one('Anchored volume profile', (a, _h, env) => [
    line({ x: a.x, y: env.plot.y }, { x: a.x, y: env.plot.y + env.plot.height }, { style: 'dotted', width: 1 }),
    ...volumeProfile(Math.round(a.index), env.candles.length - 1, env),
  ]),

  'price-range': two('Price range', (a, b, _h, env, drawing) => range(a, b, env, drawing.color, true, false)),
  'date-range': two('Date range', (a, b, _h, env, drawing) => range(a, b, env, drawing.color, false, true)),
  'date-price-range': two('Date and price range', (a, b, _h, env, drawing) => range(a, b, env, drawing.color, true, true)),
} satisfies Record<string, ToolDefinition>
