/** The last scan and the daily schedule, kept in this browser. */
import { isInterval, type Interval } from '@openview/shared'
import type { Scan } from './scan'

export interface ScanState {
  interval: Interval
  /** `HH:MM` to scan at each day, in local time; `null` when off. */
  daily: string | null
  /** The day the schedule last ran, so it runs once. */
  ranOn: string | null
  last: Scan | null
}

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

const KEY = 'openview:scan'
const EMPTY: ScanState = { interval: '1h', daily: null, ranOn: null, last: null }

export const isTimeOfDay = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

export const dayOf = (date: Date): string => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`

/** Due from the set time on, once a day; a tab opened later that day catches up. */
export function scanDue(state: Pick<ScanState, 'daily' | 'ranOn'>, now: Date): boolean {
  if (!state.daily || state.ranOn === dayOf(now)) return false
  const [hours = 0, minutes = 0] = state.daily.split(':').map(Number)
  return now.getHours() * 60 + now.getMinutes() >= hours * 60 + minutes
}

function parse(raw: string | null): ScanState {
  try {
    const saved = JSON.parse(raw ?? 'null') as Partial<ScanState> | null
    if (!saved) return EMPTY
    const last = saved.last
    return {
      interval: typeof saved.interval === 'string' && isInterval(saved.interval) ? saved.interval : EMPTY.interval,
      daily: isTimeOfDay(saved.daily) ? saved.daily : null,
      ranOn: typeof saved.ranOn === 'string' ? saved.ranOn : null,
      last: last && Array.isArray(last.results) && Array.isArray(last.failed) ? last : null,
    }
  } catch {
    return EMPTY
  }
}

export function createScanStore(storage: () => StorageLike | null) {
  let state: ScanState | null = null
  const listeners = new Set<() => void>()
  const get = (): ScanState => {
    if (state === null) {
      try {
        state = parse(storage()?.getItem(KEY) ?? null)
      } catch {
        state = EMPTY
      }
    }
    return state
  }
  return {
    get,
    update(patch: Partial<ScanState>): void {
      state = { ...get(), ...patch }
      try {
        storage()?.setItem(KEY, JSON.stringify(state))
      } catch {
        // Lasts for this session.
      }
      for (const listener of listeners) listener()
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export const scanStore = createScanStore(() => (typeof localStorage === 'undefined' ? null : localStorage))
