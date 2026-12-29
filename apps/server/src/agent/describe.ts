const MAX_VALUE = 40
const MAX_DETAIL = 100

/** What a list item is called: itself, or the indicator or tool it names. */
function nameOf(item: unknown): string | undefined {
  if (typeof item === 'string') return item
  if (typeof item !== 'object' || item === null) return undefined
  const { type, tool } = item as { type?: unknown; tool?: unknown }
  const name = type ?? tool
  return typeof name === 'string' ? name : undefined
}

/**
 * A few words on what a tool call acted on, such as `ETHUSDT · 4h`, for the
 * panel's list of steps. Long lists are counted and pictures left out.
 */
export function describeCall(args: unknown): string | undefined {
  if (typeof args !== 'object' || args === null) return undefined
  const parts = Object.entries(args).flatMap(([key, value]) => {
    if (Array.isArray(value)) {
      if (value.length === 0) return []
      const names = value.map(nameOf)
      const words = names.every((name) => name !== undefined) ? names.join(', ') : ''
      return [words && words.length <= MAX_VALUE ? words : `${value.length} ${key}`]
    }
    if (typeof value === 'number') return [`${key} ${value}`]
    if (typeof value !== 'string' || value === '' || value.startsWith('data:')) return []
    return [value.length > MAX_VALUE ? `${value.slice(0, MAX_VALUE)}…` : value]
  })
  const detail = parts.join(' · ')
  if (!detail) return undefined
  return detail.length > MAX_DETAIL ? `${detail.slice(0, MAX_DETAIL)}…` : detail
}
