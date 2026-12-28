import { describe, expect, it } from 'vitest'
import { announceFills } from './announce.ts'
import type { Fill } from './engine.ts'

const fill = (id: string, price: number) => ({ id, price, side: 'buy', qty: 1, symbol: 'A' }) as Fill

describe('fill notices', () => {
  it('names every new fill once, oldest first', () => {
    const fills = [fill('b', 98), fill('a', 99), fill('old', 100)]
    expect(announceFills(fills, 'old')).toBe('Bought 1 A at 99.00 · Bought 1 A at 98.00')
    expect(announceFills(fills, 'b')).toBeNull()
    expect(announceFills([], 'b')).toBeNull()
  })
})
