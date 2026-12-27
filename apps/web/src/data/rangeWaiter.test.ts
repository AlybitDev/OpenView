import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRangeWaiter } from './rangeWaiter'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createRangeWaiter', () => {
  it('resolves when its own command is shown', async () => {
    const waiter = createRangeWaiter(vi.fn())
    const shown = waiter.wait(1)
    waiter.finished(0, true)
    waiter.changed(1)
    waiter.finished(1, true)
    await expect(shown).resolves.toBeUndefined()
  })

  it('rejects the earlier of two overlapping requests at once', async () => {
    const waiter = createRangeWaiter(vi.fn())
    const first = expect(waiter.wait(1)).rejects.toThrow('replaced')
    const second = waiter.wait(2)
    await first
    waiter.finished(2, true)
    await expect(second).resolves.toBeUndefined()
  })

  it('cancels a command that is too slow, so it cannot apply later', async () => {
    const cancel = vi.fn()
    const late = expect(createRangeWaiter(cancel).wait(3)).rejects.toThrow('not applied')
    await vi.advanceTimersByTimeAsync(6000)
    await late
    expect(cancel).toHaveBeenCalledWith(3)
  })

  it('reports a chart the user moved, and a command that was cleared', async () => {
    const waiter = createRangeWaiter(vi.fn())
    const moved = expect(waiter.wait(1)).rejects.toThrow('moved')
    waiter.finished(1, false)
    await moved
    const cleared = expect(waiter.wait(2)).rejects.toThrow('replaced')
    waiter.changed(2)
    waiter.changed(undefined)
    await cleared
  })

  it('ignores a late report about the command before it', async () => {
    const waiter = createRangeWaiter(vi.fn())
    const shown = waiter.wait(2)
    waiter.changed(undefined)
    waiter.changed(1)
    waiter.changed(2)
    waiter.finished(2, true)
    await expect(shown).resolves.toBeUndefined()
  })
})
