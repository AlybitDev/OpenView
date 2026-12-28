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
  })

  it('drops bad rows and starts over from unreadable data', () => {
    const saved = { ...newAccount(), leverage: 900, positions: [null, { symbol: 'BTCUSDT', qty: 1 }] }
    expect(parseAccount(JSON.stringify(saved))).toMatchObject({ leverage: 1, positions: [] })
    expect(parseAccount('{nope')).toEqual(newAccount())
  })
})
