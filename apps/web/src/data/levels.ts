/** The ratios of a levelled drawing, as typed or stored. */
export const MAX_LEVELS = 24
const LIMIT = 1000

export function isLevels(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_LEVELS &&
    value.every((level) => typeof level === 'number' && Number.isFinite(level) && Math.abs(level) <= LIMIT)
  )
}

/** Adds or removes one level, keeping them in order. */
export function toggleLevel(levels: readonly number[], level: number): number[] {
  const next = levels.includes(level) ? levels.filter((other) => other !== level) : [...levels, level]
  return next.sort((a, b) => a - b)
}
