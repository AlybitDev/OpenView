import { afterEach, describe, expect, it, vi } from 'vitest'
import { randomId } from './id.ts'

describe('randomId', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('works where randomUUID is missing, as over plain http', () => {
    const { getRandomValues } = crypto
    vi.stubGlobal('crypto', { getRandomValues: getRandomValues.bind(crypto) })
    const ids = new Set(Array.from({ length: 100 }, randomId))
    expect(ids.size).toBe(100)
    expect([...ids][0]).toMatch(/^[0-9a-f]{32}$/)
  })
})
