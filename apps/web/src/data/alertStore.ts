import type { AlertCondition, AlertEvent, AlertStatus, PriceAlert } from './alerts'

const STORAGE_KEY = 'openview:alerts'
const CONDITIONS: readonly AlertCondition[] = ['crossing', 'above', 'below']
const STATUSES: readonly AlertStatus[] = ['active', 'triggered', 'stopped']
const MAX_EVENTS = 100

export interface AlertState {
  alerts: PriceAlert[]
  events: AlertEvent[]
}

const EMPTY: AlertState = { alerts: [], events: [] }

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface AlertStore {
  load(): AlertState
  save(state: AlertState): void
}

/** Alerts and their log, persisted locally. Bad rows are dropped individually. */
export function createAlertStore(storage: StorageLike): AlertStore {
  return {
    load() {
      try {
        const raw = storage.getItem(STORAGE_KEY)
        if (!raw) return EMPTY
        const parsed: unknown = JSON.parse(raw)
        if (typeof parsed !== 'object' || parsed === null) return EMPTY

        const body = parsed as Partial<AlertState>
        return {
          alerts: Array.isArray(body.alerts) ? body.alerts.filter(isAlert) : [],
          events: Array.isArray(body.events) ? body.events.filter(isEvent) : [],
        }
      } catch {
        return EMPTY
      }
    },

    save(state) {
      try {
        storage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            alerts: state.alerts.filter(isAlert),
            events: state.events.filter(isEvent).slice(0, MAX_EVENTS),
          }),
        )
      } catch {
        // Quota or private mode: alerts still work for this session.
      }
    },
  }
}

export function browserAlertStore(): AlertStore {
  try {
    return createAlertStore(window.localStorage)
  } catch {
    return { load: () => EMPTY, save: () => {} }
  }
}

function isAlert(value: unknown): value is PriceAlert {
  if (typeof value !== 'object' || value === null) return false
  const alert = value as Partial<PriceAlert>
  return (
    typeof alert.id === 'string' &&
    typeof alert.symbol === 'string' &&
    typeof alert.price === 'number' &&
    Number.isFinite(alert.price) &&
    typeof alert.createdAt === 'number' &&
    (alert.triggeredAt === undefined ||
      (typeof alert.triggeredAt === 'number' && Number.isFinite(alert.triggeredAt))) &&
    CONDITIONS.includes(alert.condition as AlertCondition) &&
    STATUSES.includes(alert.status as AlertStatus)
  )
}

function isEvent(value: unknown): value is AlertEvent {
  if (typeof value !== 'object' || value === null) return false
  const event = value as Partial<AlertEvent>
  return (
    typeof event.id === 'string' &&
    typeof event.alertId === 'string' &&
    typeof event.symbol === 'string' &&
    typeof event.target === 'number' &&
    typeof event.price === 'number' &&
    typeof event.time === 'number' &&
    CONDITIONS.includes(event.condition as AlertCondition)
  )
}
