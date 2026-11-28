import { describe, expect, it, vi } from 'vitest'
import { createCachedFetcher } from './cachedFetcher.ts'

describe('createCachedFetcher', () => {
  it('serves repeated keys from cache within the TTL', async () => {
    let now = 1_000
    const load = vi.fn(async (input: string) => `value:${input}`)
    const fetchValue = createCachedFetcher({
      load,
      keyOf: (input) => input,
      ttlMs: () => 500,
      now: () => now,
    })

    await expect(fetchValue('a')).resolves.toBe('value:a')
    await expect(fetchValue('a')).resolves.toBe('value:a')
    expect(load).toHaveBeenCalledTimes(1)

    now += 501
    await expect(fetchValue('a')).resolves.toBe('value:a')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('coalesces concurrent requests into one load', async () => {
    let release: (value: string) => void = () => {}
    const load = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = resolve
        }),
    )
    const fetchValue = createCachedFetcher({ load, keyOf: () => 'k', ttlMs: () => 1_000 })

    const first = fetchValue('ignored')
    const second = fetchValue('ignored')

    release('done')
    await expect(Promise.all([first, second])).resolves.toEqual(['done', 'done'])
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('does not cache failures', async () => {
    const load = vi
      .fn<(input: string) => Promise<string>>()
      .mockRejectedValueOnce(new Error('upstream down'))
      .mockResolvedValueOnce('ok')
    const fetchValue = createCachedFetcher({ load, keyOf: (input) => input, ttlMs: () => 1_000 })

    await expect(fetchValue('a')).rejects.toThrow('upstream down')
    await expect(fetchValue('a')).resolves.toBe('ok')
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('evicts the oldest entry past the size limit', async () => {
    const load = vi.fn(async (input: string) => input)
    const fetchValue = createCachedFetcher({
      load,
      keyOf: (input) => input,
      ttlMs: () => 10_000,
      maxEntries: 2,
    })

    await fetchValue('a')
    await fetchValue('b')
    await fetchValue('c')
    await fetchValue('a')

    expect(load).toHaveBeenCalledTimes(4)
  })
})
