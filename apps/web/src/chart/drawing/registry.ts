import { fibTools } from './tools/fib'
import { forecastTools } from './tools/forecast'
import { lineTools } from './tools/lines'
import { mediaTools } from './tools/media'
import { patternTools } from './tools/patterns'
import { shapeTools } from './tools/shapes'
import type { Drawing, DrawingKind, ToolDefinition } from './types'

export const DEFAULT_COLOR = '#2962ff'

/** Every drawing tool. The type check fails if a kind has no definition. */
export const TOOLS: Record<DrawingKind, ToolDefinition> = {
  ...lineTools,
  ...fibTools,
  ...patternTools,
  ...forecastTools,
  ...shapeTools,
  ...mediaTools,
}

export function isDrawingKind(value: unknown): value is DrawingKind {
  return typeof value === 'string' && Object.hasOwn(TOOLS, value)
}

export function newDrawing(
  kind: DrawingKind,
  points: Drawing['points'],
  id: string,
  text?: string,
): Drawing {
  const tool = TOOLS[kind]
  const initial = text ?? tool.text
  return {
    id,
    kind,
    points,
    color: tool.color ?? DEFAULT_COLOR,
    width: tool.width ?? 1.5,
    style: 'solid',
    ...(initial === undefined ? {} : { text: initial }),
  }
}
