import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT_SYNC } from '../chart/layouts.ts'
import { loadLayoutSettings, saveLayoutSettings, type StorageLike } from './layoutSettings.ts'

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

describe('layout settings', () => {
  it('falls back to one pane and no linking', () => {
    expect(loadLayoutSettings(memoryStorage())).toEqual({
      count: 1,
      sync: DEFAULT_LAYOUT_SYNC,
    })
  })

  it('round-trips a layout and its toggles', () => {
    const storage = memoryStorage()
    saveLayoutSettings(storage, {
      count: 6,
      sync: { ...DEFAULT_LAYOUT_SYNC, symbol: true, interval: true },
    })
    expect(loadLayoutSettings(storage)).toMatchObject({
      count: 6,
      sync: { symbol: true, interval: true },
    })
  })

  it('rejects counts that are not offered', () => {
    expect(
      loadLayoutSettings(memoryStorage({ 'openview:layout': '{"count":11}' })).count,
    ).toBe(1)
  })

  it('coerces missing toggle fields to false', () => {
    expect(
      loadLayoutSettings(memoryStorage({ 'openview:layout': '{"count":4,"sync":{"symbol":true}}' })),
    ).toEqual({
      count: 4,
      sync: { ...DEFAULT_LAYOUT_SYNC, symbol: true },
    })
  })

  it('survives malformed JSON and blocked storage', () => {
    expect(loadLayoutSettings(memoryStorage({ 'openview:layout': ']' })).count).toBe(1)

    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {},
    }
    expect(loadLayoutSettings(blocked).count).toBe(1)
    expect(() => saveLayoutSettings(blocked, { count: 2, sync: DEFAULT_LAYOUT_SYNC })).not.toThrow()
  })
})
