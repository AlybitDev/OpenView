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

const reached = (daily: string, now: Date) => {
  const [hours = 0, minutes = 0] = daily.split(':').map(Number)
  return now.getHours() * 60 + now.getMinutes() >= hours * 60 + minutes
}

/** The day of the newest time the schedule has passed. */
const latestDay = (daily: string, now: Date) =>
  reached(daily, now)
    ? dayOf(now)
    : dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))

/** Due from the set time on, once a day; a tab opened later catches up on a missed one. */
export function scanDue(state: Pick<ScanState, 'daily' | 'ranOn'>, now: Date): boolean {
  if (!state.daily || state.ranOn === dayOf(now)) return false
  // A schedule that has not been marked has nothing earlier to catch up on.
  return state.ranOn === null ? reached(state.daily, now) : state.ranOn !== latestDay(state.daily, now)
}

/** A new or changed schedule starts at its next time, not this instant. */
export const scheduleDaily = (daily: string | null, now: Date): Pick<ScanState, 'daily' | 'ranOn'> => ({
  daily,
  ranOn: daily === null ? null : latestDay(daily, now),
})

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
  let raw: string | null = null
  let state: ScanState | null = null
  const listeners = new Set<() => void>()
  // Read each time, so another tab's changes are never written over.
  const get = (): ScanState => {
    let saved = raw
    try {
      const available = storage()
      if (available) saved = available.getItem(KEY)
    } catch {
      // Blocked storage: it lasts for this session.
    }
    if (state === null || saved !== raw) {
      raw = saved
      state = parse(saved)
    }
    return state
  }
  return {
    get,
    update(patch: Partial<ScanState>): void {
      state = { ...get(), ...patch }
      try {
        const text = JSON.stringify(state)
        storage()?.setItem(KEY, text)
        raw = text
      } catch {
        // Lasts for this session.
      }
      for (const listener of listeners) listener()
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      if (typeof window !== 'undefined') window.addEventListener('storage', listener)
      return () => {
        listeners.delete(listener)
        if (typeof window !== 'undefined') window.removeEventListener('storage', listener)
      }
    },
  }
}

export const scanStore = createScanStore(() => (typeof localStorage === 'undefined' ? null : localStorage))
