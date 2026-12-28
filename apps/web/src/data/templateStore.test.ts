import { describe, expect, it } from 'vitest'
import { toggleLevel } from './levels.ts'
import { createTemplateStore } from './templateStore.ts'

const look = { color: '#ffffff', width: 2, style: 'dashed' as const, levels: [0, 0.5, 1] }

function memory() {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

describe('drawing templates', () => {
  it('saves, replaces and removes named templates and a default, across reloads', () => {
    const storage = memory()
    const store = createTemplateStore(storage)
    expect(store.save('fibonacci', '  ', look)).toBe(false)
    store.save('fibonacci', 'Golden', look)
    store.save('fibonacci', 'Golden', { ...look, width: 4 })
    store.setDefault('fibonacci', look)
    const again = createTemplateStore(storage)
    expect(again.get('fibonacci').named).toEqual([{ name: 'Golden', look: { ...look, width: 4 } }])
    expect(again.get('fibonacci').byDefault).toEqual(look)
    again.remove('fibonacci', 'Golden')
    again.setDefault('fibonacci', null)
    expect(again.get('fibonacci')).toEqual({ named: [] })
  })

  it('keeps levels in order when toggled', () => {
    expect(toggleLevel([0, 1], 0.5)).toEqual([0, 0.5, 1])
    expect(toggleLevel([0, 0.5, 1], 0.5)).toEqual([0, 1])
  })
})

describe('drawing templates across tabs and failures', () => {
  it('builds on what another tab saved', () => {
    const storage = memory()
    const [a, b] = [createTemplateStore(storage), createTemplateStore(storage)]
    a.get('fibonacci')
    b.get('trendline')
    a.save('fibonacci', 'Mine', look)
    b.save('trendline', 'Theirs', look)
    expect(createTemplateStore(storage).get('fibonacci').named).toHaveLength(1)
    expect(a.get('trendline').named).toHaveLength(1)
  })

  it('says when a change is only in memory', () => {
    const store = createTemplateStore({
      getItem: () => null,
      setItem: () => {
        throw new Error('full')
      },
    })
    store.save('ray', 'Kept', look)
    expect(store.isSaved()).toBe(false)
    expect(store.get('ray').named).toHaveLength(1)
  })
})
