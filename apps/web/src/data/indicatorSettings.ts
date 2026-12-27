/** The indicators on the chart and their saved configuration. */
import {
  definition,
  INDICATOR_TYPES,
  type Indicator,
  type IndicatorType,
} from '../chart/indicatorCatalog'

export type IndicatorSettings = Indicator[]

export const MAX_INDICATORS = 20

const STORAGE_KEY = 'openview:indicators'
const COLORS = ['#2962ff', '#f0b90b', '#e879f9', '#22d3ee', '#a3e635', '#fb923c', '#f472b6', '#34d399']

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const isColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

/** Keeps the values that are in range; the rest stay as they were. */
function readParams(type: IndicatorType, raw: unknown, base: Record<string, number>): Record<string, number> {
  const source = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  return Object.fromEntries(
    definition(type).params.map(({ key, value, min, max, integer }) => {
      const next = source[key]
      const valid =
        typeof next === 'number' && next >= min && next <= max && (!integer || Number.isInteger(next))
      return [key, valid ? next : (base[key] ?? value)]
    }),
  )
}

function nextId(list: IndicatorSettings, type: IndicatorType): string {
  let count = 1
  while (list.some((indicator) => indicator.id === `${type}-${count}`)) count += 1
  return `${type}-${count}`
}

/** Adds a copy; a second one of a type gets its own colour. */
export function addIndicator(
  list: IndicatorSettings,
  type: IndicatorType,
  options: { params?: unknown; color?: unknown } = {},
): IndicatorSettings {
  if (list.length >= MAX_INDICATORS) return list
  const copies = list.filter((indicator) => indicator.type === type).length
  const fallback = copies === 0 ? definition(type).color : (COLORS[(copies - 1) % COLORS.length] as string)
  const added: Indicator = {
    id: nextId(list, type),
    type,
    params: readParams(type, options.params, {}),
    color: isColor(options.color) ? options.color : fallback,
  }
  return [...list, added]
}

export function removeIndicator(list: IndicatorSettings, id: string): IndicatorSettings {
  return list.filter((indicator) => indicator.id !== id)
}

/** Changes one copy; values outside their range are ignored. */
export function updateIndicator(
  list: IndicatorSettings,
  id: string,
  change: { params?: unknown; color?: unknown },
): IndicatorSettings {
  return list.map((indicator) =>
    indicator.id === id
      ? {
          ...indicator,
          params: readParams(indicator.type, change.params, indicator.params),
          color: isColor(change.color) ? change.color : indicator.color,
        }
      : indicator,
  )
}

export function defaultIndicatorSettings(): IndicatorSettings {
  return addIndicator([], 'volume')
}

/** Reads the list, or the on/off settings older versions saved. */
export function loadIndicatorSettings(storage: StorageLike): IndicatorSettings {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return defaultIndicatorSettings()
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return defaultIndicatorSettings()

    const known = (type: unknown): type is IndicatorType => INDICATOR_TYPES.includes(type as IndicatorType)
    if (Array.isArray(parsed)) {
      let list: IndicatorSettings = []
      for (const entry of parsed as (Partial<Indicator> | null)[]) {
        if (!entry || !known(entry.type)) continue
        list = addIndicator(list, entry.type, entry)
        const added = list.at(-1)
        // Keep the saved id, so the assistant's references survive a reload.
        if (added && typeof entry.id === 'string' && !list.slice(0, -1).some((i) => i.id === entry.id)) {
          added.id = entry.id
        }
      }
      return list
    }

    const old = parsed as Record<string, Record<string, unknown> | undefined>
    let list: IndicatorSettings = []
    for (const type of ['sma', 'ema', 'bb', 'vwap', 'rsi', 'stoch', 'atr', 'macd', 'volume'] as const) {
      if (old[type]?.enabled ?? type === 'volume') list = addIndicator(list, type, { params: old[type] })
    }
    return list
  } catch {
    return defaultIndicatorSettings()
  }
}

export function saveIndicatorSettings(storage: StorageLike, settings: IndicatorSettings): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Quota or private mode: the current session keeps its settings.
  }
}

export function browserIndicatorStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
