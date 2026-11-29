import { describe, expect, it } from 'vitest'
import { createAlertStore, type StorageLike } from './alertStore.ts'
import type { AlertEvent, PriceAlert } from './alerts.ts'

function memoryStorage(seed: Record<string, string> = {}): StorageLike {
  const values = { ...seed }
  return {
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value
    },
    removeItem: (key) => {
      delete values[key]
    },
  }
}

const alert: PriceAlert = {
  id: 'a',
  symbol: 'BTCUSDT',
  condition: 'crossing',
  price: 60_000,
  createdAt: 1,
  status: 'active',
}

const event: AlertEvent = {
  id: 'e',
  alertId: 'a',
  symbol: 'BTCUSDT',
  condition: 'crossing',
  target: 60_000,
  price: 60_010,
  time: 2,
}

describe('alert store', () => {
  it('starts empty', () => {
    expect(createAlertStore(memoryStorage()).load()).toEqual({ alerts: [], events: [] })
  })

  it('round-trips alerts and events', () => {
    const storage = memoryStorage()
    const store = createAlertStore(storage)
    store.save({ alerts: [alert], events: [event] })
    expect(store.load()).toEqual({ alerts: [alert], events: [event] })
  })

  it('drops malformed rows instead of failing everything', () => {
    const storage = memoryStorage({
      'openview:alerts': JSON.stringify({
        alerts: [alert, { id: 'broken' }],
        events: [event, 'nope'],
      }),
    })
    expect(createAlertStore(storage).load()).toEqual({ alerts: [alert], events: [event] })
  })

  it('rejects a non-numeric triggeredAt', () => {
    const storage = memoryStorage({
      'openview:alerts': JSON.stringify({
        alerts: [
          { ...alert, status: 'triggered', triggeredAt: 'yesterday' },
          { ...alert, status: 'triggered', triggeredAt: 123 },
        ],
        events: [],
      }),
    })
    const loaded = createAlertStore(storage).load()
    expect(loaded.alerts).toHaveLength(1)
    expect(loaded.alerts[0]?.triggeredAt).toBe(123)
  })

  it('ignores malformed JSON', () => {
    expect(createAlertStore(memoryStorage({ 'openview:alerts': '][' })).load()).toEqual({
      alerts: [],
      events: [],
    })
  })

  it('caps the log', () => {
    const storage = memoryStorage()
    const store = createAlertStore(storage)
    const events = Array.from({ length: 150 }, (_, index) => ({ ...event, id: `e${index}` }))
    store.save({ alerts: [], events })
    expect(store.load().events).toHaveLength(100)
  })

  it('survives blocked storage', () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {},
    }
    const store = createAlertStore(storage)
    expect(store.load()).toEqual({ alerts: [], events: [] })
    expect(() => store.save({ alerts: [alert], events: [] })).not.toThrow()
  })
})
