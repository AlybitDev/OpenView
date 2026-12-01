import { describe, expect, it } from 'vitest'
import {
  TOOL_MENUS,
  allToolEntries,
  allToolItems,
  implementedTools,
  matchesShortcut,
  searchToolEntries,
  toolForShortcut,
} from './toolbox.ts'

const NONE = { altKey: false, shiftKey: false, ctrlKey: false, metaKey: false }

describe('tool catalogue', () => {
  it('has no duplicate labels inside a menu', () => {
    const labels = allToolItems().map((item) => item.label)
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('only exposes tools the drawing layer understands', () => {
    const tools = implementedTools()
    expect(tools).toContain('trendline')
    expect(tools).toContain('ray')
    expect(tools).toContain('horizontal')
    expect(tools).toContain('horizontal-ray')
    expect(tools).toContain('vertical')
    expect(tools).toContain('extended')
    expect(tools).toContain('angle')
    expect(tools).toContain('crossline')
    expect(tools).toContain('rectangle')
    expect(tools).toContain('fibonacci')
    expect(tools).toContain('parallel-channel')
    expect(tools).toContain('flat-top-bottom')
    expect(tools).toContain('disjoint-channel')
    expect(tools).toContain('pitchfork')
    expect(tools).toContain('schiff-pitchfork')
    expect(tools).toContain('regression-trend')
  })

  it('every section has a title and at least one item', () => {
    for (const menu of TOOL_MENUS) {
      expect(menu.sections.length).toBeGreaterThan(0)
      for (const section of menu.sections) {
        expect(section.title.length).toBeGreaterThan(0)
        expect(section.items.length).toBeGreaterThan(0)
      }
    }
  })

  it('keeps every item attached to its menu', () => {
    expect(allToolEntries()).toHaveLength(allToolItems().length)
  })
})

describe('searchToolEntries', () => {
  it('matches labels case-insensitively', () => {
    const labels = searchToolEntries('CHANNEL').map((entry) => entry.item.label)
    expect(labels).toContain('Parallel channel')
    expect(labels).toContain('Disjoint channel')
    expect(labels).toContain('Fib channel')
  })

  it('returns nothing for an empty query', () => {
    expect(searchToolEntries('   ')).toEqual([])
  })

  it('returns no entries when nothing matches', () => {
    expect(searchToolEntries('no such tool')).toEqual([])
  })
})

describe('matchesShortcut', () => {
  it('matches the key and modifiers exactly', () => {
    expect(matchesShortcut('Alt + T', { ...NONE, altKey: true, key: 't' })).toBe(true)
    expect(matchesShortcut('Alt + T', { ...NONE, altKey: true, key: 'T' })).toBe(true)
    expect(matchesShortcut('Alt + T', { ...NONE, key: 't' })).toBe(false)
    expect(matchesShortcut('Alt + T', { ...NONE, altKey: true, shiftKey: true, key: 't' })).toBe(
      false,
    )
  })

  it('handles two modifiers', () => {
    expect(
      matchesShortcut('Alt + Shift + R', { ...NONE, altKey: true, shiftKey: true, key: 'r' }),
    ).toBe(true)
    expect(matchesShortcut('Alt + Shift + R', { ...NONE, altKey: true, key: 'r' })).toBe(false)
  })
})

describe('toolForShortcut', () => {
  it('maps a registered shortcut to its tool', () => {
    expect(toolForShortcut({ ...NONE, altKey: true, key: 't' })).toBe('trendline')
    expect(toolForShortcut({ ...NONE, altKey: true, key: 'h' })).toBe('horizontal')
    expect(toolForShortcut({ ...NONE, altKey: true, key: 'j' })).toBe('horizontal-ray')
    expect(toolForShortcut({ ...NONE, altKey: true, key: 'v' })).toBe('vertical')
    expect(toolForShortcut({ ...NONE, altKey: true, key: 'c' })).toBe('crossline')
  })

  it('ignores unbound keys', () => {
    expect(toolForShortcut({ ...NONE, altKey: true, key: 'q' })).toBeNull()
    expect(toolForShortcut({ ...NONE, key: 'a' })).toBeNull()
  })
})
