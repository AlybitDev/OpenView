import { describe, expect, it } from 'vitest'
import { createDrawing } from '../chart/drawings'
import { createDrawingStore, type StorageLike } from './drawingStore'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

const trendline = createDrawing(
  'trendline',
  [
    { index: 1, price: 100 },
    { index: 5, price: 120 },
  ],
  { id: 'd1', color: '#f0b90b' },
)

describe('createDrawingStore', () => {
  it('round-trips drawings per series', () => {
    const storage = memoryStorage()
    const store = createDrawingStore(storage)

    store.save('BTCUSDT|15m', [trendline])
    expect(store.load('BTCUSDT|15m')).toEqual([trendline])
    expect(store.load('ETHUSDT|1h')).toEqual([])
  })

  it('keeps other series when saving one', () => {
    const store = createDrawingStore(memoryStorage())
    store.save('A', [trendline])
    store.save('B', [])

    expect(store.load('A')).toEqual([trendline])
    expect(store.load('B')).toEqual([])
  })

  it('survives corrupt JSON', () => {
    const store = createDrawingStore(memoryStorage({ 'openview:drawings': '{nope' }))
    expect(store.load('BTCUSDT|15m')).toEqual([])
  })

  it('accepts the newer drawing kinds', () => {
    const storage = memoryStorage()
    const store = createDrawingStore(storage)
    const rectangle = createDrawing(
      'rectangle',
      [
        { index: 1, price: 10 },
        { index: 4, price: 20 },
      ],
      { id: 'r', color: '#fff' },
    )
    const channel = createDrawing(
      'parallel-channel',
      [
        { index: 1, price: 10 },
        { index: 4, price: 20 },
        { index: 1, price: 15 },
      ],
      { id: 'ch', color: '#fff' },
    )
    const flat = createDrawing(
      'flat-top-bottom',
      [
        { index: 1, price: 10 },
        { index: 4, price: 20 },
        { index: 2, price: 15 },
      ],
      { id: 'ft', color: '#fff' },
    )
    const regression = createDrawing(
      'regression-trend',
      [
        { index: 1, price: 10 },
        { index: 4, price: 20 },
      ],
      { id: 'rt', color: '#fff' },
    )
    const disjoint = createDrawing(
      'disjoint-channel',
      [
        { index: 1, price: 10 },
        { index: 4, price: 20 },
        { index: 1, price: 15 },
        { index: 4, price: 25 },
      ],
      { id: 'dj', color: '#fff' },
    )
    const pitchfork = createDrawing(
      'pitchfork',
      [
        { index: 1, price: 10 },
        { index: 4, price: 20 },
        { index: 6, price: 15 },
      ],
      { id: 'pf', color: '#fff' },
    )
    const schiff = createDrawing(
      'schiff-pitchfork',
      [
        { index: 1, price: 10 },
        { index: 4, price: 20 },
        { index: 6, price: 15 },
      ],
      { id: 'sp', color: '#fff' },
    )

    store.save('A', [rectangle, channel, flat, disjoint, pitchfork, schiff, regression])
    expect(store.load('A')).toEqual([
      rectangle,
      channel,
      flat,
      disjoint,
      pitchfork,
      schiff,
      regression,
    ])
  })

  it('drops entries that are not drawings', () => {
    const storage = memoryStorage({
      'openview:drawings': JSON.stringify({
        'BTCUSDT|15m': [trendline, { id: 1 }, null, { kind: 'circle', points: [] }],
      }),
    })

    expect(createDrawingStore(storage).load('BTCUSDT|15m')).toEqual([trendline])
  })

  it('keeps anchor times but rejects a malformed one', () => {
    const timed = {
      ...trendline,
      points: trendline.points.map((point, index) => ({ ...point, time: 1_000 + index })),
    }
    const malformed = {
      ...trendline,
      id: 'bad-time',
      points: [{ index: 1, price: 2, time: 'yesterday' }],
    }
    const storage = memoryStorage({
      'openview:drawings': JSON.stringify({ 'BTCUSDT|15m': [timed, malformed] }),
    })

    expect(createDrawingStore(storage).load('BTCUSDT|15m')).toEqual([timed])
  })

  it('rejects an infinite anchor time from raw JSON', () => {
    const storage = memoryStorage({
      'openview:drawings':
        '{"BTCUSDT|15m":[{"id":"bad","kind":"trendline","color":"#fff","points":[{"index":1,"price":2,"time":1e400}]}]}',
    })

    expect(createDrawingStore(storage).load('BTCUSDT|15m')).toEqual([])
  })

  it('ignores a non-object bucket', () => {
    const store = createDrawingStore(memoryStorage({ 'openview:drawings': '[1,2,3]' }))
    expect(store.load('any')).toEqual([])
  })

  it('clears one series without touching the others', () => {
    const store = createDrawingStore(memoryStorage())
    store.save('A', [trendline])
    store.save('B', [trendline])

    store.clear('A')
    expect(store.load('A')).toEqual([])
    expect(store.load('B')).toEqual([trendline])
  })

  it('does not throw when the store rejects writes', () => {
    const store = createDrawingStore({
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      },
      removeItem: () => {},
    })

    expect(() => store.save('BTCUSDT|15m', [trendline])).not.toThrow()
  })
})
