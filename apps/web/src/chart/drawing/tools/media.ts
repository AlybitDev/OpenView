/** Tables, pictures, stickers and icons. */
import { add, arc } from '../geometry'
import type { Point, Shape, ToolDefinition } from '../types'
import { badge, label, line, one, two } from './shared'

export const TABLE_ROWS = 12
export const TABLE_COLUMNS = 6
const CELL_HEIGHT = 22
/** Shapes are built without a canvas, so widths are estimated per character. */
const CHAR_WIDTH = 6.6
/** A solid card in both themes, so the rows stay readable over candles. */
const CARD = '#1e222d'
const CARD_TEXT = '#d1d4dc'

export const EMOJIS = ['🚀', '🔥', '💎', '📈', '📉', '⚠️', '✅', '❌', '👀', '🎯', '🐂', '🐻', '💰', '🛑', '⭐', '❓'] as const

export const STICKERS = ['TO THE MOON', 'BUY THE DIP', 'TAKE PROFIT', 'STOP HUNT', 'BREAKOUT', 'FAKEOUT', 'BULLISH', 'BEARISH'] as const

/** Our own glyphs, as points within a box from -1 to 1. */
const GLYPHS: Record<string, readonly (readonly [number, number])[]> = {
  star: Array.from({ length: 10 }, (_, i) => {
    const angle = (Math.PI / 5) * i - Math.PI / 2
    const radius = i % 2 === 0 ? 1 : 0.42
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const
  }),
  heart: [[0, 0.9], [-0.85, 0.05], [-1, -0.35], [-0.75, -0.75], [-0.35, -0.8], [0, -0.45], [0.35, -0.8], [0.75, -0.75], [1, -0.35], [0.85, 0.05]],
  check: [[-1, 0], [-0.65, -0.35], [-0.3, 0], [0.65, -0.95], [1, -0.6], [-0.3, 0.7]],
  cross: [[-1, -0.65], [-0.65, -1], [0, -0.35], [0.65, -1], [1, -0.65], [0.35, 0], [1, 0.65], [0.65, 1], [0, 0.35], [-0.65, 1], [-1, 0.65], [-0.35, 0]],
  up: [[0, -1], [1, 0], [0.4, 0], [0.4, 1], [-0.4, 1], [-0.4, 0], [-1, 0]],
  down: [[0, 1], [-1, 0], [-0.4, 0], [-0.4, -1], [0.4, -1], [0.4, 0], [1, 0]],
  bolt: [[0.25, -1], [-0.65, 0.15], [-0.05, 0.15], [-0.3, 1], [0.65, -0.2], [0.05, -0.2]],
  diamond: [[0, -1], [0.8, 0], [0, 1], [-0.8, 0]],
}

export const ICONS: readonly string[] = [...Object.keys(GLYPHS), 'circle']

/** Rows are lines and cells are split by `|`. */
export function tableCells(text: string): string[][] {
  return text
    .split('\n')
    .slice(0, TABLE_ROWS)
    .map((row) => row.split('|').slice(0, TABLE_COLUMNS).map((cell) => cell.trim()))
}

function table(at: Point, text: string): Shape[] {
  const rows = tableCells(text)
  const columns = Math.max(...rows.map((row) => row.length))
  const widths = Array.from({ length: columns }, (_, i) =>
    Math.max(48, ...rows.map((row) => Math.ceil((row[i]?.length ?? 0) * CHAR_WIDTH) + 16)),
  )
  const width = widths.reduce((sum, value) => sum + value, 0)
  const height = rows.length * CELL_HEIGHT
  const box = [at, add(at, { x: width, y: 0 }), add(at, { x: width, y: height }), add(at, { x: 0, y: height })]
  const shapes: Shape[] = [{ type: 'path', points: box, closed: true, fill: CARD, alpha: 0.94, width: 1, style: 'solid' }]
  for (let row = 1; row < rows.length; row += 1) {
    const y = at.y + row * CELL_HEIGHT
    shapes.push(line({ x: at.x, y }, { x: at.x + width, y }, { width: 1, style: 'solid' }))
  }
  let x = at.x
  widths.forEach((cell, column) => {
    if (column > 0) shapes.push(line({ x, y: at.y }, { x, y: at.y + height }, { width: 1, style: 'solid' }))
    rows.forEach((row, i) => {
      const value = row[column]
      if (value) shapes.push(label({ x: x + 8, y: at.y + i * CELL_HEIGHT + CELL_HEIGHT / 2 }, value, { align: 'left', color: CARD_TEXT }))
    })
    x += cell
  })
  return shapes
}

export const mediaTools = {
  table: one('Table', (a, _h, _env, drawing) => table(a, drawing.text || 'Level | Price'), {
    text: 'Level | Price\nEntry | \nStop | ',
    multiline: true,
  }),
  image: two('Image', (a, b, _h, _env, drawing) => {
    const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]
    if (drawing.src) return [{ type: 'image', a, b, src: drawing.src }]
    return [
      { type: 'path', points: corners, closed: true, fill: drawing.color, alpha: 0.08, style: 'dashed', width: 1 },
      label({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, 'Choose a picture in the toolbar'),
    ]
  }),
  sticker: one('Sticker', (a, _h, _env, drawing) => [badge(a, drawing.text || STICKERS[0], drawing.color)], {
    text: STICKERS[0],
    choices: STICKERS,
  }),
  icon: one(
    'Icon',
    (a, _h, _env, drawing) => {
      const name = drawing.text && ICONS.includes(drawing.text) ? drawing.text : 'star'
      const size = 9 + drawing.width * 2
      const glyph = GLYPHS[name]
      const points = glyph ? glyph.map(([x, y]) => ({ x: a.x + x * size, y: a.y + y * size })) : arc(a, size, size)
      return [{ type: 'path', points, closed: true, fill: drawing.color, alpha: 1, stroke: false }]
    },
    { text: 'star', choices: ICONS },
  ),
} satisfies Record<string, ToolDefinition>
