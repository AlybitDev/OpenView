import type { Drawing, DrawingKind } from '../chart/drawings'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface DrawingStore {
  load(seriesKey: string): Drawing[]
  save(seriesKey: string, drawings: Drawing[]): void
  clear(seriesKey: string): void
}

const STORAGE_KEY = 'openview:drawings'
const KINDS: readonly DrawingKind[] = [
  'trendline',
  'horizontal',
  'horizontal-ray',
  'vertical',
  'ray',
  'extended',
  'angle',
  'crossline',
  'rectangle',
  'fibonacci',
  'parallel-channel',
  'flat-top-bottom',
  'disjoint-channel',
  'pitchfork',
  'schiff-pitchfork',
  'regression-trend',
]

type Bucket = Record<string, Drawing[]>

/**
 * Drawings persist per symbol+interval in localStorage. Anything unreadable is
 * dropped rather than crashing the chart: this data is user convenience, not
 * state worth failing over.
 */
export function createDrawingStore(storage: StorageLike): DrawingStore {
  function readBucket(): Bucket {
    try {
      const raw = storage.getItem(STORAGE_KEY)
      if (!raw) return {}
      const parsed: unknown = JSON.parse(raw)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}

      const bucket: Bucket = {}
      for (const [key, value] of Object.entries(parsed)) {
        if (Array.isArray(value)) bucket[key] = value.filter(isDrawing)
      }
      return bucket
    } catch {
      return {}
    }
  }

  return {
    load(seriesKey) {
      return readBucket()[seriesKey] ?? []
    },

    save(seriesKey, drawings) {
      const bucket = readBucket()
      bucket[seriesKey] = drawings
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(bucket))
      } catch {
        // Quota or a disabled store: keep the session usable.
      }
    },

    clear(seriesKey) {
      const bucket = readBucket()
      delete bucket[seriesKey]
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(bucket))
      } catch {
        // Same as above: clearing is best-effort.
      }
    },
  }
}

/** Browser store, or a no-op when storage is unavailable (private mode, SSR). */
export function browserDrawingStore(): DrawingStore {
  try {
    return createDrawingStore(window.localStorage)
  } catch {
    return { load: () => [], save: () => {}, clear: () => {} }
  }
}

function isDrawing(value: unknown): value is Drawing {
  if (typeof value !== 'object' || value === null) return false
  const drawing = value as Partial<Drawing>
  return (
    typeof drawing.id === 'string' &&
    typeof drawing.color === 'string' &&
    typeof drawing.kind === 'string' &&
    KINDS.includes(drawing.kind as DrawingKind) &&
    Array.isArray(drawing.points) &&
    drawing.points.every(
      (point) =>
        typeof point === 'object' &&
        point !== null &&
        typeof (point as { index?: unknown }).index === 'number' &&
        typeof (point as { price?: unknown }).price === 'number' &&
        ((point as { time?: unknown }).time === undefined ||
          (typeof (point as { time?: unknown }).time === 'number' &&
            Number.isFinite((point as { time?: unknown }).time))),
    )
  )
}
