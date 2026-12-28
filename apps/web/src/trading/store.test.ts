import { describe, expect, it, vi } from 'vitest'
import { newAccount } from './engine.ts'
import { createPaperStore, parseAccount } from './store.ts'

const memory = () => {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

describe('paper account storage', () => {
  it('keeps the same object until something changes, and shares it between tabs', () => {
    const storage = memory()
    const first = createPaperStore(() => storage)
    const second = createPaperStore(() => storage)
    const listener = vi.fn()
    first.subscribe(listener)

    const before = first.get()
    expect(first.get()).toBe(before)
    expect(first.update((state) => state)).toBe(before)
    expect(listener).not.toHaveBeenCalled()

    second.update((state) => ({ ...state, balance: 5 }))
    first.update((state) => ({ ...state, balance: state.balance + 1 }))
    expect(second.get().balance).toBe(6)
  })

  it('keeps working when storage refuses writes', () => {
    const store = createPaperStore(() => ({
      getItem: () => null,
      setItem: () => {
        throw new Error('full')
      },
    }))
    store.update((state) => ({ ...state, balance: 1 }))
    expect(store.get().balance).toBe(1)
    expect(store.isSaved()).toBe(false)
  })

  it('saves what it could not before, at the next change', () => {
    const storage = memory()
    let broken = true
    const store = createPaperStore(() => ({
      getItem: storage.getItem,
      setItem: (k: string, v: string) => {
        if (broken) throw new Error('full')
        storage.setItem(k, v)
      },
    }))
    store.update((state) => ({ ...state, balance: 1 }))
    broken = false
    store.update((state) => state)
    expect(store.isSaved()).toBe(true)
    expect(createPaperStore(() => storage).get().balance).toBe(1)
  })

  it('starts over when the saved account is removed', () => {
    const data = new Map<string, string>()
    const store = createPaperStore(() => ({
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    }))
    store.update((state) => ({ ...state, balance: 5 }))
    data.clear()
    expect(store.get()).toEqual(newAccount())
  })

  it('refuses impossible rows and a second position in one market', () => {
    const order = { id: 'o', symbol: 'A', side: 'buy', type: 'limit', qty: -1, price: 90, createdAt: 1 }
    const position = { symbol: 'A', qty: 1, avgPrice: 100, openedAt: 1 }
    const saved = { ...newAccount(), orders: [order], positions: [position, { ...position, qty: 2 }] }
    expect(parseAccount(JSON.stringify(saved))).toMatchObject({ orders: [], positions: [position] })
  })

  it('drops bad rows and starts over from unreadable data', () => {
    const saved = { ...newAccount(), leverage: 900, positions: [null, { symbol: 'BTCUSDT', qty: 1 }] }
    expect(parseAccount(JSON.stringify(saved))).toMatchObject({ leverage: 1, positions: [] })
    expect(parseAccount('{nope')).toEqual(newAccount())
  })
})
