import type { Handle, Point, Shape, Stroke, ToolDefinition } from '../types'

/** Level colours for ratio tools; our own palette. */
export const LEVEL_COLORS = [
  '#787b86', '#ef6f6c', '#f2a65a', '#7bc86c', '#45b7a8', '#5aa9e6', '#787b86', '#7c83fd',
  '#c77dff', '#f06595', '#ffd166',
]

export const levelColor = (index: number): string => LEVEL_COLORS[index % LEVEL_COLORS.length] ?? '#787b86'

export const line = (a: Point, b: Point, options: Stroke & { extend?: 'a' | 'b' | 'both'; arrow?: boolean } = {}): Shape => ({
  type: 'line',
  a,
  b,
  ...options,
})

export const fill = (points: readonly Point[], color: string, alpha = 0.12): Shape => ({
  type: 'path',
  points,
  closed: true,
  fill: color,
  stroke: false,
  alpha,
})

export const label = (
  at: Point,
  text: string,
  options: Partial<Extract<Shape, { type: 'text' }>> = {},
): Shape => ({ type: 'text', at, text, align: 'center', baseline: 'middle', ...options })

/** A badge: light text on the drawing's colour. */
export const badge = (at: Point, text: string, color: string, baseline: 'top' | 'middle' | 'bottom' = 'middle'): Shape =>
  label(at, text, { background: color, color: '#ffffff', baseline })

type Build2 = (a: Handle, b: Handle, ...rest: Parameters<ToolDefinition['shapes']>) => Shape[]
type Build3 = (a: Handle, b: Handle, c: Handle, ...rest: Parameters<ToolDefinition['shapes']>) => Shape[]

/** A two-click tool; shows nothing until both anchors exist. */
export function two(name: string, build: Build2, extra: Partial<ToolDefinition> = {}): ToolDefinition {
  return {
    label: name,
    points: 2,
    shapes: (handles, env, drawing) => {
      const [a, b] = handles
      return a && b ? build(a, b, handles, env, drawing) : []
    },
    ...extra,
  }
}

/** A three-click tool; the first two anchors preview as a line. */
export function three(name: string, build: Build3, extra: Partial<ToolDefinition> = {}): ToolDefinition {
  return {
    label: name,
    points: 3,
    shapes: (handles, env, drawing) => {
      const [a, b, c] = handles
      if (a && b && c) return build(a, b, c, handles, env, drawing)
      return a && b ? [line(a, b)] : []
    },
    ...extra,
  }
}

export function one(
  name: string,
  build: (a: Handle, ...rest: Parameters<ToolDefinition['shapes']>) => Shape[],
  extra: Partial<ToolDefinition> = {},
): ToolDefinition {
  return {
    label: name,
    points: 1,
    shapes: (handles, env, drawing) => (handles[0] ? build(handles[0], handles, env, drawing) : []),
    ...extra,
  }
}

/** A length of time in the two largest units that matter. */
export const span = (ms: number): string => {
  const minutes = Math.round(Math.abs(ms) / 60_000)
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
  return `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h`
}
