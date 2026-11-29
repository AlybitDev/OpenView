import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PANEL_WIDTH,
  MAX_PANEL_WIDTH,
  MIN_PANEL_WIDTH,
  clampPanelWidth,
  loadPanelWidth,
  savePanelWidth,
  type StorageLike,
} from './panelWidth.ts'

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

describe('clampPanelWidth', () => {
  it('keeps the dock inside its bounds', () => {
    expect(clampPanelWidth(100)).toBe(MIN_PANEL_WIDTH)
    expect(clampPanelWidth(5000)).toBe(MAX_PANEL_WIDTH)
    expect(clampPanelWidth(480)).toBe(480)
  })

  it('falls back for non-numbers', () => {
    expect(clampPanelWidth(Number.NaN)).toBe(DEFAULT_PANEL_WIDTH)
    expect(clampPanelWidth(Number.POSITIVE_INFINITY)).toBe(DEFAULT_PANEL_WIDTH)
  })
})

describe('panel width storage', () => {
  it('defaults when unset', () => {
    expect(loadPanelWidth(memoryStorage())).toBe(DEFAULT_PANEL_WIDTH)
  })

  it('round-trips a clamped width', () => {
    const storage = memoryStorage()
    savePanelWidth(storage, 5000)
    expect(loadPanelWidth(storage)).toBe(MAX_PANEL_WIDTH)
  })

  it('ignores junk and survives blocked storage', () => {
    expect(loadPanelWidth(memoryStorage({ 'openview:panelWidth': 'wide' }))).toBe(
      DEFAULT_PANEL_WIDTH,
    )

    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {},
    }
    expect(loadPanelWidth(blocked)).toBe(DEFAULT_PANEL_WIDTH)
    expect(() => savePanelWidth(blocked, 480)).not.toThrow()
  })
})
