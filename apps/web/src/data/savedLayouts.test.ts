import { describe, expect, it } from 'vitest'
import { DEFAULT_LAYOUT_SYNC } from '../chart/layouts.ts'
import {
  MAX_LAYOUT_NAME,
  MAX_SAVED_LAYOUTS,
  createSavedLayoutStore,
  loadSavedLayouts,
  normaliseLayoutName,
  removeSavedLayout,
  saveNamedLayout,
  saveSavedLayouts,
  type SavedLayout,
  type StorageLike,
} from './savedLayouts.ts'

function memoryStorage(seed: Record<string, string> = {}): StorageLike & {
  values: Record<string, string>
} {
  const values = { ...seed }
  return {
    values,
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value
    },
    removeItem: (key) => {
      delete values[key]
    },
  }
}

function layout(overrides: Partial<SavedLayout> = {}): SavedLayout {
  return {
    id: 'layout-1',
    name: 'Morning',
    panes: [
      { symbol: 'BTCUSDT', interval: '15m' },
      { symbol: 'ETHUSDT', interval: '1h' },
    ],
    sync: { ...DEFAULT_LAYOUT_SYNC, symbol: true },
    ...overrides,
  }
}

describe('normaliseLayoutName', () => {
  it('trims, collapses whitespace and caps length', () => {
    expect(normaliseLayoutName('  Swing   setup ')).toBe('Swing setup')
    expect(normaliseLayoutName('x'.repeat(MAX_LAYOUT_NAME + 5))).toHaveLength(MAX_LAYOUT_NAME)
  })
})

describe('saveNamedLayout', () => {
  const panes = [{ symbol: 'SOLUSDT', interval: '5m' as const }]

  it('adds the newest layout first with the injected id', () => {
    const next = saveNamedLayout([], { name: 'Scalp', panes, sync: DEFAULT_LAYOUT_SYNC }, () => 'id-1')

    expect(next).toEqual([
      { id: 'id-1', name: 'Scalp', panes, sync: DEFAULT_LAYOUT_SYNC },
    ])
  })

  it('updates a layout with the same name instead of duplicating it', () => {
    const existing = layout({ id: 'keep-me', name: 'morning' })
    const next = saveNamedLayout([existing], { name: 'Morning', panes, sync: DEFAULT_LAYOUT_SYNC }, () => 'new')

    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({ id: 'keep-me', name: 'Morning', panes })
  })

  it('ignores a blank name and caps the list', () => {
    expect(saveNamedLayout([], { name: '   ', panes, sync: DEFAULT_LAYOUT_SYNC })).toEqual([])

    const many = Array.from({ length: MAX_SAVED_LAYOUTS }, (_, index) =>
      layout({ id: `id-${index}`, name: `Layout ${index}` }),
    )
    const next = saveNamedLayout(many, { name: 'New', panes, sync: DEFAULT_LAYOUT_SYNC }, () => 'new')
    expect(next).toHaveLength(MAX_SAVED_LAYOUTS)
    expect(next[0]?.id).toBe('new')
    expect(next.at(-1)?.name).toBe(`Layout ${MAX_SAVED_LAYOUTS - 2}`)
  })
})

describe('removeSavedLayout', () => {
  it('drops only the requested id', () => {
    const next = removeSavedLayout([layout(), layout({ id: 'layout-2', name: 'Evening' })], 'layout-1')
    expect(next.map((entry) => entry.id)).toEqual(['layout-2'])
  })
})

describe('saved layout storage', () => {
  it('round-trips layouts through the store', () => {
    const storage = memoryStorage()
    const store = createSavedLayoutStore(storage)
    store.save([layout()])

    expect(store.load()).toEqual([layout()])
  })

  it('drops malformed records but keeps valid ones', () => {
    const storage = memoryStorage({
      'openview:saved-layouts': JSON.stringify([
        layout(),
        { id: '', name: 'No id', panes: [] },
        { ...layout({ id: 'bad-panes' }), panes: [{ symbol: 'NOPE', interval: '15m' }] },
        {
          ...layout({ id: 'bad-count' }),
          panes: Array.from({ length: 17 }, () => ({ symbol: 'BTCUSDT', interval: '15m' })),
        },
        layout({ id: 'duplicate', name: 'Duplicate' }),
        layout({ id: 'duplicate', name: 'Again' }),
      ]),
    })

    expect(loadSavedLayouts(storage).map((entry) => entry.id)).toEqual(['layout-1', 'duplicate'])
  })

  it('coerces missing sync flags to false', () => {
    const storage = memoryStorage({
      'openview:saved-layouts': JSON.stringify([
        { id: 'x', name: 'No sync', panes: [{ symbol: 'BTCUSDT', interval: '1d' }] },
      ]),
    })

    expect(loadSavedLayouts(storage)[0]?.sync).toEqual(DEFAULT_LAYOUT_SYNC)
  })

  it('keeps USD-quoted panes, as served by Binance.US', () => {
    const storage = memoryStorage({
      'openview:saved-layouts': JSON.stringify([
        layout({ id: 'usd', panes: [{ symbol: 'BTCUSD', interval: '1h' }] }),
      ]),
    })

    expect(loadSavedLayouts(storage)[0]?.panes).toEqual([{ symbol: 'BTCUSD', interval: '1h' }])
  })

  it('survives malformed JSON and blocked storage', () => {
    expect(loadSavedLayouts(memoryStorage({ 'openview:saved-layouts': ']' }))).toEqual([])

    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {},
    }
    expect(loadSavedLayouts(blocked)).toEqual([])
    expect(() => saveSavedLayouts(blocked, [layout()])).not.toThrow()
  })
})

describe('normaliseLayoutName', () => {
  it('gives the same name when applied twice to a name cut at a space', () => {
    const once = normaliseLayoutName(`${'a'.repeat(31)}  b`)
    expect(normaliseLayoutName(once)).toBe(once)
  })
})
