import { describe, expect, it } from 'vitest'
import { latestOnly } from './latest.ts'

describe('latestOnly', () => {
  it('lets only the newest request apply its answer', () => {
    const next = latestOnly()
    const first = next()
    expect(first()).toBe(true)
    const second = next()
    expect([first(), second()]).toEqual([false, true])
  })
})
