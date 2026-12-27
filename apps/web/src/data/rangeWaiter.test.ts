import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { showPreset } from '../chart/ranges'
import { createRangeWaiter } from './rangeWaiter'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('createRangeWaiter', () => {
  it('resolves when its own command is shown', async () => {
    const waiter = createRangeWaiter()
    const shown = waiter.wait(1, vi.fn())
    waiter.finished(0, true)
    waiter.changed(1)
    waiter.finished(1, true)
    await expect(shown).resolves.toBeUndefined()
  })

  it('rejects the earlier of two overlapping requests at once', async () => {
    const waiter = createRangeWaiter()
    const first = expect(waiter.wait(1, vi.fn())).rejects.toThrow('replaced')
    const second = waiter.wait(2, vi.fn())
    await first
    waiter.finished(2, true)
    await expect(second).resolves.toBeUndefined()
  })

  it('cancels a command that is too slow, so it cannot apply later', async () => {
    const cancel = vi.fn()
    const late = expect(createRangeWaiter().wait(3, cancel)).rejects.toThrow('not applied')
    await vi.advanceTimersByTimeAsync(6000)
    await late
    expect(cancel).toHaveBeenCalled()
  })

  it('reports a chart the user moved, and a command that was cleared', async () => {
    const waiter = createRangeWaiter()
    const moved = expect(waiter.wait(1, vi.fn())).rejects.toThrow('moved')
    waiter.finished(1, false)
    await moved
    const cleared = expect(waiter.wait(2, vi.fn())).rejects.toThrow('replaced')
    waiter.changed(2)
    waiter.changed(undefined)
    await cleared
  })

  it('ignores a late report about the command before it', async () => {
    const waiter = createRangeWaiter()
    const shown = waiter.wait(2, vi.fn())
    waiter.changed(undefined)
    waiter.changed(1)
    waiter.changed(2)
    waiter.finished(2, true)
    await expect(shown).resolves.toBeUndefined()
  })

  it('keeps history that arrives after the timeout from moving the chart', async () => {
    const withdrawal = new AbortController()
    const view = { showFrom: vi.fn() }
    const candles = [{ time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }]
    const late = expect(createRangeWaiter().wait(1, () => withdrawal.abort())).rejects.toThrow('not applied')
    await vi.advanceTimersByTimeAsync(6000)
    await late
    // No re-render has happened: the pane's callback still runs.
    expect(showPreset(view, candles, 'All', withdrawal.signal)).toBe(false)
    expect(view.showFrom).not.toHaveBeenCalled()
    expect(showPreset(view, candles, 'All', new AbortController().signal)).toBe(true)
    expect(view.showFrom).toHaveBeenCalledWith(0, 1)
  })
})
