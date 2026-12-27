import { afterEach, describe, expect, it, vi } from 'vitest'
import { createThemeStore } from './theme.ts'

afterEach(() => vi.unstubAllGlobals())

describe('theme store', () => {
  it('starts dark, remembers a change and tells subscribers once', () => {
    const saved = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    })
    const store = createThemeStore()
    const listener = vi.fn()
    store.subscribe(listener)
    expect(store.get()).toBe('dark')

    store.set('light')
    store.set('light')
    expect(listener).toHaveBeenCalledTimes(1)
    expect(createThemeStore().get()).toBe('light')
  })

  it('works without storage', () => {
    const store = createThemeStore()
    store.set('light')
    expect(store.get()).toBe('light')
  })
})
