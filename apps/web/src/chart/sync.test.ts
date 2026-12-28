import { describe, expect, it, vi } from 'vitest'
import type { ChartController, Crosshair, TimeRange } from './controller.ts'
import { DEFAULT_LAYOUT_SYNC, type LayoutSync } from './layouts.ts'
import { joinSync } from './sync.ts'

function chart() {
  const sent: { crosshair?: (at: Crosshair | null) => void; range?: (range: TimeRange) => void } = {}
  const controller = {
    onCrosshair: (listener: (at: Crosshair | null) => void) => ((sent.crosshair = listener), () => {}),
    onViewRange: (listener: (range: TimeRange) => void) => ((sent.range = listener), () => {}),
    showCrosshair: vi.fn(),
    dropCrosshair: vi.fn(),
    followRange: vi.fn(),
  }
  return { sent, controller, as: controller as unknown as ChartController }
}

describe('chart sync', () => {
  it('passes on only what is linked, and never back to the source', () => {
    const [a, b] = [chart(), chart()]
    let sync: LayoutSync = DEFAULT_LAYOUT_SYNC
    joinSync(a.as, () => [a.as, b.as], () => sync)
    const at = { symbol: 'A', time: 1, price: 2 }
    const range = { from: 1, to: 9 }
    a.sent.crosshair?.(at)
    a.sent.range?.(range)
    expect(b.controller.showCrosshair).toHaveBeenLastCalledWith(null, a.as)
    expect(b.controller.followRange).not.toHaveBeenCalled()
    sync = { ...sync, crosshair: true, time: true }
    a.sent.crosshair?.(at)
    a.sent.range?.(range)
    expect(b.controller.showCrosshair).toHaveBeenLastCalledWith(at, a.as)
    expect(b.controller.followRange).toHaveBeenLastCalledWith(range, true)
    sync = { ...sync, dateRange: true }
    a.sent.range?.(range)
    expect(b.controller.followRange).toHaveBeenLastCalledWith(range, false)
    expect(a.controller.followRange).not.toHaveBeenCalled()
  })

  it('removes only the crosshair a departing chart supplied', () => {
    const [a, c] = [chart(), chart()]
    const leave = joinSync(c.as, () => [a.as, c.as], () => DEFAULT_LAYOUT_SYNC)
    leave()
    expect(a.controller.dropCrosshair).toHaveBeenCalledWith(c.as)
    expect(a.controller.showCrosshair).not.toHaveBeenCalled()
  })
})
