import {
  DEFAULT_LAYOUT_SYNC,
  LAYOUT_COUNTS,
  type LayoutCount,
  type LayoutSync,
} from '../chart/layouts'

const STORAGE_KEY = 'openview:layout'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface LayoutSettings {
  count: LayoutCount
  sync: LayoutSync
}

const FALLBACK: LayoutSettings = { count: 1, sync: { ...DEFAULT_LAYOUT_SYNC } }

function isCount(value: unknown): value is LayoutCount {
  return typeof value === 'number' && (LAYOUT_COUNTS as readonly number[]).includes(value)
}

/** The saved grid and link toggles; unknown values fall back instead of throwing. */
export function loadLayoutSettings(storage: StorageLike): LayoutSettings {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return FALLBACK
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return FALLBACK

    const body = parsed as Partial<LayoutSettings>
    const sync = body.sync
    return {
      count: isCount(body.count) ? body.count : FALLBACK.count,
      sync: {
        symbol: typeof sync?.symbol === 'boolean' ? sync.symbol : false,
        interval: typeof sync?.interval === 'boolean' ? sync.interval : false,
        crosshair: typeof sync?.crosshair === 'boolean' ? sync.crosshair : false,
        time: typeof sync?.time === 'boolean' ? sync.time : false,
        dateRange: typeof sync?.dateRange === 'boolean' ? sync.dateRange : false,
      },
    }
  } catch {
    return FALLBACK
  }
}

export function saveLayoutSettings(storage: StorageLike, settings: LayoutSettings): void {
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ count: settings.count, sync: settings.sync }),
    )
  } catch {
    // Quota or private mode: the current session keeps its layout.
  }
}

export function browserLayoutStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}
