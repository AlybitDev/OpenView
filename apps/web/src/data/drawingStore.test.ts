import { describe, expect, it, vi } from 'vitest'
import { newDrawing } from '../chart/drawing/registry'
import { createDrawingStore, type StorageLike } from './drawingStore'

function memory(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) }
}

const line = newDrawing('trendline', [{ time: 1000, price: 100 }, { time: 2000, price: 120 }], 'd1')

describe('createDrawingStore', () => {
  it('persists per symbol and notifies subscribers', () => {
    const storage = memory()
    const store = createDrawingStore(storage)
    const listener = vi.fn()
    store.subscribe(listener)
    store.commit('BTCUSDT', [line])

    expect(listener).toHaveBeenCalledOnce()
    expect(createDrawingStore(storage).get('BTCUSDT')).toEqual([line])
    expect(store.get('ETHUSDT')).toEqual([])
  })

  it('keeps a stable list until something changes', () => {
    const store = createDrawingStore(memory())
    expect(store.get('BTCUSDT')).toBe(store.get('BTCUSDT'))
  })

  it('undoes and redoes, folding amendments into one step', () => {
    const store = createDrawingStore(memory())
    store.commit('BTCUSDT', [line])
    store.commit('BTCUSDT', [{ ...line, text: 'a' }])
    store.amend('BTCUSDT', [{ ...line, text: 'ab' }])
    store.undo('BTCUSDT')
    expect(store.get('BTCUSDT')).toEqual([line])
    store.redo('BTCUSDT')
    expect(store.get('BTCUSDT')[0]?.text).toBe('ab')
  })

  it('migrates the per-interval format, merging timeframes', () => {
    const old = (id: string, time?: number) => ({
      id,
      kind: 'horizontal',
      color: '#f0b90b',
      points: [{ index: 3, price: 10, ...(time === undefined ? {} : { time }) }],
    })
    const storage = memory({
      'openview:drawings': JSON.stringify({ 'BTCUSDT|15m': [old('a', 5)], 'BTCUSDT|1h': [old('b', 6), old('c')] }),
    })
    const drawings = createDrawingStore(storage).get('BTCUSDT')
    expect(drawings.map((d) => d.id)).toEqual(['a', 'b'])
    expect(drawings[0]?.points).toEqual([{ time: 5, price: 10 }])
    expect(drawings[0]?.color).toBe('#f0b90b')
  })

  it('drops unreadable data instead of crashing', () => {
    expect(createDrawingStore(memory({ 'openview:drawings:v2': '{nope' })).get('BTCUSDT')).toEqual([])
    const bad = JSON.stringify({ BTCUSDT: [{ id: 'x', kind: 'unknown' }, line] })
    expect(createDrawingStore(memory({ 'openview:drawings:v2': bad })).get('BTCUSDT')).toEqual([line])
  })

  it('does not erase what another tab saved, and can pick it up', () => {
    const storage = memory()
    const first = createDrawingStore(storage)
    const second = createDrawingStore(storage)
    first.commit('BTCUSDT', [line])
    second.commit('ETHUSDT', [line])
    expect(createDrawingStore(storage).get('BTCUSDT')).toEqual([line])

    expect(second.get('BTCUSDT')).toEqual([line])
    first.commit('BTCUSDT', [])
    second.reload()
    expect(second.get('BTCUSDT')).toEqual([])
  })

  it('works without storage', () => {
    const store = createDrawingStore(null)
    store.commit('BTCUSDT', [line])
    expect(store.get('BTCUSDT')).toEqual([line])
  })
})

describe('drawings that could not be saved', () => {
  it('are reported and written again with the next save', () => {
    const data = new Map<string, string>()
    let full = true
    const store = createDrawingStore({
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => {
        if (full) throw new Error('quota')
        data.set(k, v)
      },
    })
    const line = { id: 'a', kind: 'horizontal' as const, points: [{ time: 1, price: 1 }], color: '#ffffff', width: 1, style: 'solid' as const }
    store.commit('A', [line])
    expect(store.isSaved()).toBe(false)
    full = false
    store.commit('B', [line])
    expect(store.isSaved()).toBe(true)
    expect(createDrawingStore({ getItem: (k) => data.get(k) ?? null, setItem: () => {} }).get('A')).toEqual([line])
  })
})
