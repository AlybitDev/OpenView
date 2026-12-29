import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDrawingStore } from '../data/drawingStore'
import { newDrawing } from './drawing/registry'
import { ChartController, type ChartData, type ChartEvents } from './controller'
import type { Candle } from './types'

const candles: Candle[] = Array.from({ length: 300 }, (_, i) => ({
  time: 1_000_000 + i * 60_000,
  open: 100,
  high: 110,
  low: 90,
  close: 105,
  volume: 1,
}))

/** Enough of a canvas for hit testing; painting never runs in these tests. */
const canvas = () => ({ getContext: () => ({ measureText: () => ({ width: 10 }) }) }) as unknown as HTMLCanvasElement

function setup(data: Partial<ChartData> = {}) {
  const handlers = new Map<string, (event: unknown) => void>()
  const host = {
    style: {},
    addEventListener: (type: string, handler: (event: unknown) => void) => void handlers.set(type, handler),
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture: () => {},
  } as unknown as HTMLElement
  const store = createDrawingStore(null)
  const events: ChartEvents = {
    onHover: vi.fn(),
    onSelect: vi.fn(),
    onToolDone: vi.fn(),
    onUserView: vi.fn(),
    onModes: vi.fn(),
    onNeedHistory: vi.fn(),
  }
  const controller = new ChartController(host, canvas(), canvas(), store, events)
  const input: ChartData = {
    symbol: 'BTCUSDT',
    candles,
    overlays: [],
    studies: [],
    countdown: undefined,
    tool: 'cursor',
    magnet: 'off',
    hidden: false,
    locked: false,
    chartType: 'candles',
    ...data,
  }
  controller.update(input)
  resize?.([{ contentRect: { width: 800, height: 400 } }])
  const fire = (type: string, x: number, y: number) =>
    handlers.get(type)?.({ clientX: x, clientY: y, pointerId: 1, button: 0, timeStamp: 0, pointerType: 'mouse' })
  const key = (name: string) => controller.handleKey({ key: name } as KeyboardEvent)
  return { controller, store, events, fire, key, input, host }
}

let resize: ((entries: { contentRect: { width: number; height: number } }[]) => void) | undefined

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: typeof resize) {
      resize = callback
    }
    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
})
afterEach(() => vi.unstubAllGlobals())

describe('bars under a pointer', () => {
  it('has none without data', () => {
    const { controller } = setup({ candles: [] })
    expect(controller.barAt(10)).toBeNull()
    expect(controller.barFrom(0, 1)).toBeNull()
  })

  it('rounds to the nearest bar, from the host’s left edge, within what is loaded', () => {
    const { controller, host } = setup()
    const bar = controller.barAt(400)
    const next = controller.barFrom(bar?.time ?? 0, 1)
    if (!bar || !next) throw new Error('no bars')
    const middle = (bar.x + next.x) / 2
    expect(controller.barAt(middle - 0.1)?.index).toBe(bar.index)
    expect(controller.barAt(middle + 0.1)?.index).toBe(next.index)

    host.getBoundingClientRect = () => ({ left: 50, top: 0 }) as DOMRect
    expect(controller.barAt(bar.x + 50)).toEqual(bar)
    expect(controller.barAt(-1e6)?.index).toBe(0)
    expect(controller.barAt(1e6)?.index).toBe(candles.length - 1)
    expect(controller.barFrom(candles[0]?.time ?? 0, -5)?.index).toBe(0)
  })

  it('finds the same bar after older history arrives', () => {
    const { controller, input } = setup()
    const before = controller.barAt(400)
    const older = Array.from({ length: 100 }, (_, i) => ({ ...(candles[0] as Candle), time: 1_000_000 - (100 - i) * 60_000 }))
    controller.update({ ...input, candles: [...older, ...candles] })
    expect(controller.barFrom(before?.time ?? 0, 0)?.index).toBe((before?.index ?? 0) + 100)
  })
})

describe('ChartController gestures', () => {
  it('draws a two-point tool by press, drag and release', () => {
    const { store, fire, events } = setup({ tool: 'trendline' })
    fire('pointerdown', 100, 100)
    fire('pointermove', 300, 200)
    fire('pointerup', 300, 200)
    expect(store.get('BTCUSDT')).toHaveLength(1)
    expect(events.onToolDone).toHaveBeenCalledOnce()
  })

  it('commits nothing when the browser cancels the pointer', () => {
    const { store, fire } = setup({ tool: 'trendline' })
    fire('pointerdown', 100, 100)
    fire('pointermove', 300, 200)
    fire('pointercancel', 300, 200)
    expect(store.get('BTCUSDT')).toEqual([])
  })

  it('moves a drawing with the cursor, unless Escape abandons the drag', () => {
    const { store, fire, key, controller } = setup({ tool: 'horizontal' })
    fire('pointerdown', 200, 150)
    fire('pointerup', 200, 150)
    const before = store.get('BTCUSDT')
    controller.update({ ...setup().input, tool: 'cursor' })

    fire('pointerdown', 400, 150)
    fire('pointermove', 400, 250)
    key('Escape')
    fire('pointerup', 400, 250)
    expect(store.get('BTCUSDT')).toBe(before)

    fire('pointerdown', 400, 150)
    fire('pointermove', 400, 250)
    fire('pointerup', 400, 250)
    expect(store.get('BTCUSDT')[0]?.points[0]?.price).toBeLessThan(before[0]?.points[0]?.price ?? 0)
  })

  it('hands a copy of an assistant drawing to the user', () => {
    const { store, controller } = setup()
    store.commit('BTCUSDT', [{ ...newDrawing('horizontal', [{ time: 1_000_000, price: 100 }], 'ai'), agent: true }])
    controller.cloneSelected(store.get('BTCUSDT')[0])
    expect(store.get('BTCUSDT')[1]?.agent).toBe(false)
  })

  it('pans by dragging empty space and reports the user view', () => {
    const { controller, fire, events } = setup()
    const start = controller.currentView.offset
    fire('pointerdown', 300, 200)
    fire('pointermove', 350, 200)
    fire('pointerup', 350, 200)
    expect(controller.currentView.offset).toBeLessThan(start)
    expect(events.onUserView).toHaveBeenCalled()
  })
})

describe('ChartController views', () => {
  it('fits a preset against history it has not received yet', () => {
    const { controller } = setup()
    controller.showFrom(0, 10_000)
    expect(controller.currentView.bars).toBeCloseTo(10_400)
  })

  it('keeps a scrolled-back window still when live bars arrive', () => {
    const { controller, input } = setup()
    controller.scrollBy(-50)
    const offset = controller.currentView.offset
    const last = candles[candles.length - 1] as Candle
    controller.update({ ...input, candles: [...candles, { ...last, time: last.time + 60_000 }] })
    expect(controller.currentView.offset).toBe(offset - 1)
  })

  it('reports auto-fit coming back after a manual price scale', () => {
    const { controller, fire, events } = setup()
    fire('pointerdown', 780, 150)
    fire('pointermove', 780, 220)
    fire('pointerup', 780, 220)
    expect(events.onModes).toHaveBeenLastCalledWith({ auto: false, log: false })
    controller.reset()
    expect(events.onModes).toHaveBeenLastCalledWith({ auto: true, log: false })
  })

  it('shows every bar of a very long history', () => {
    const { controller } = setup()
    controller.showFrom(0, 210_500)
    expect(controller.currentView.bars).toBeGreaterThan(210_500)
  })

  it('fits Heikin Ashi to the bars it paints, not the raw ones', () => {
    // After a gap up, the smoothed bars trail far below the raw ones in view.
    const gap = Array.from({ length: 28 }, (_, i) => {
      const price = i < 20 ? 10 : 100
      return { time: i * 60_000, open: price, high: price + 1, low: price - 1, close: price, volume: 1 }
    })
    const lowest = (chartType: 'candles' | 'heikin-ashi') => {
      const { controller } = setup({ candles: gap, chartType })
      controller.restoreView({ bars: 8, offset: 0 })
      return controller['extent']().min
    }
    expect(lowest('candles')).toBeGreaterThan(90)
    expect(lowest('heikin-ashi')).toBeLessThan(60)
  })

  it('reports scale mode changes made by commands', () => {
    const { controller, events } = setup()
    controller.toggleLog()
    expect(events.onModes).toHaveBeenLastCalledWith({ auto: true, log: true })
  })
})

describe('ChartController price coordinates', () => {
  const offset = (controller: ChartController, top: number) => {
    const { host } = controller as unknown as { host: { getBoundingClientRect: () => unknown } }
    host.getBoundingClientRect = () => ({ left: 0, top })
  }

  it('round-trips between page position and price, on linear and log scales', () => {
    const { controller } = setup()
    offset(controller, 50)
    for (const log of [false, true]) {
      if (log) controller.toggleLog()
      const y = controller.priceToPixel(100)
      expect(y).not.toBeNull()
      expect(controller.pixelToPrice((y ?? 0) + 50)).toBeCloseTo(100, 6)
    }
  })

  it('hides prices outside the price pane and clamps the pointer into it', () => {
    const { controller } = setup({ studies: [{ id: 'rsi', label: 'RSI', color: '#000000', values: [] }] })
    expect(controller.priceToPixel(1_000_000)).toBeNull()
    for (const clientY of [-500, 5000]) {
      const price = controller.pixelToPrice(clientY) ?? 0
      expect(controller.priceToPixel(price)).not.toBeNull()
    }
  })

  it('has no answer without candles', () => {
    const { controller } = setup({ candles: [] })
    expect(controller.priceToPixel(100)).toBeNull()
    expect(controller.pixelToPrice(100)).toBeNull()
  })
})

describe('ChartController time coordinates', () => {
  const at = (index: number) => candles[index]?.time ?? 0

  it('has no answer without candles, or before the loaded ones', () => {
    expect(setup({ candles: [] }).controller.timeToPixel(at(0))).toBeNull()
    const { controller } = setup()
    expect(controller.timeToPixel(at(0) - 1)).toBeNull()
    expect(controller.timeToPixel(at(0))).not.toBeNull()
  })

  it('keeps bars evenly spaced, and lands on them after older history arrives', () => {
    const { controller, input } = setup({ candles: candles.slice(100) })
    const x = (index: number) => controller.timeToPixel(at(index)) ?? Number.NaN
    expect(x(299) - x(298)).toBeCloseTo(x(298) - x(297))
    expect(controller.timeToPixel(at(0))).toBeNull()
    const before = x(299)
    controller.update({ ...input, candles })
    expect(x(299)).toBeCloseTo(before)
    expect(controller.timeToPixel(at(0))).not.toBeNull()
  })

  it('moves with panning and zooming', () => {
    const { controller, key } = setup()
    const x = (index: number) => controller.timeToPixel(at(index)) ?? Number.NaN
    const [last, gap] = [x(299), x(299) - x(298)]
    key('ArrowLeft')
    expect(x(299)).toBeGreaterThan(last)
    key('+')
    expect(x(299) - x(298)).toBeGreaterThan(gap)
  })
})

describe('ChartController measure', () => {
  const measured = (controller: ChartController) => (controller as unknown as { measure: { done: boolean } | null }).measure

  it('puts the tool away after the second point and keeps the reading until the next click', () => {
    const { controller, events, fire, input } = setup({ tool: 'measure' })
    fire('pointerdown', 100, 200)
    fire('pointerup', 100, 200)
    expect(events.onToolDone).not.toHaveBeenCalled()
    fire('pointerdown', 300, 100)
    expect(events.onToolDone).toHaveBeenCalledOnce()
    fire('pointerup', 300, 100)
    controller.update({ ...input, tool: 'cursor' })
    expect(measured(controller)?.done).toBe(true)
    fire('pointerdown', 200, 150)
    expect(measured(controller)).toBeNull()
  })

  it('waits for a second point after a still click, even when the magnet moves the anchor', () => {
    const { controller, events, fire } = setup({ tool: 'measure', magnet: 'strong' })
    fire('pointerdown', 100, 200)
    fire('pointerup', 100, 200)
    expect(events.onToolDone).not.toHaveBeenCalled()
    expect(measured(controller)?.done).toBe(false)
  })

  it('drops a finished reading on an axis press too', () => {
    const { controller, fire } = setup({ tool: 'measure' })
    for (const [x, y] of [[780, 100], [300, 390]] as const) {
      fire('pointerdown', 100, 200)
      fire('pointerdown', 300, 100)
      fire('pointerup', 300, 100)
      fire('pointerdown', x, y)
      fire('pointerup', x, y)
      expect(measured(controller)).toBeNull()
    }
  })
})

describe('ChartController sync', () => {
  it('reports its pointer and range, and follows another without echoing', () => {
    const { controller, fire } = setup()
    const crosshairs: unknown[] = []
    const ranges: { from: number; to: number }[] = []
    controller.onCrosshair((at) => crosshairs.push(at))
    controller.onViewRange((range) => ranges.push(range))
    fire('pointermove', 200, 150)
    expect(crosshairs.at(-1)).toMatchObject({ symbol: 'BTCUSDT' })
    fire('pointerleave', 0, 0)
    expect(crosshairs.at(-1)).toBeNull()
    controller.zoomBy(0.5)
    const [range] = ranges
    expect(range).toBeDefined()
    controller.reset()
    ranges.length = 0
    controller.followRange(range ?? { from: 0, to: 0 }, false)
    expect(controller.currentView.bars).toBeCloseTo(70, 0)
    expect(ranges).toEqual([])
  })
})

describe('ChartController following', () => {
  const rightEdge = (controller: ChartController) => controller.currentView.offset
  const old = { from: 1_000_000 - 400 * 60_000, to: 1_000_000 - 300 * 60_000 }
  const older: Candle[] = Array.from({ length: 1000 }, (_, i) => ({ ...(candles[0] as Candle), time: 1_000_000 + (i - 700) * 60_000 }))

  it('applies a range again once the history for it has loaded', () => {
    const { controller, input } = setup()
    controller.followRange(old, false)
    const clamped = rightEdge(controller)
    controller.update({ ...input, candles: older })
    expect(rightEdge(controller)).toBeLessThan(clamped)
    expect(controller.currentView.bars).toBeCloseTo(100, 0)
  })

  it('forgets the range once the user moves the chart', () => {
    const { controller, input } = setup()
    controller.followRange(old, false)
    controller.reset()
    controller.update({ ...input, candles: older })
    expect(rightEdge(controller)).toBe(10)
  })

  it('refreshes the shared crosshair when the view scrolls under a resting pointer', () => {
    const { controller, fire } = setup()
    const times: number[] = []
    controller.onCrosshair((at) => at && times.push(at.time))
    fire('pointermove', 200, 150)
    controller.scrollBy(-20)
    expect((times.at(-2) ?? 0) - (times.at(-1) ?? 0)).toBe(20 * 60_000)
  })
})

describe('ChartController pictures', () => {
  it('writes to the market it was chosen on, and leaves redo alone when the frame is gone', () => {
    const { controller, store, input } = setup()
    const frame = newDrawing('image', [{ time: 1_000_000, price: 100 }, { time: 1_060_000, price: 101 }], 'p')
    store.commit('BTCUSDT', [frame])
    controller.update({ ...input, symbol: 'ETHUSDT' })
    controller.setPicture('BTCUSDT', 'p', 'data:image/png;base64,AA==')
    expect(store.get('BTCUSDT')[0]?.src).toBe('data:image/png;base64,AA==')
    store.undo('BTCUSDT')
    store.undo('BTCUSDT')
    controller.setPicture('BTCUSDT', 'p', 'data:image/png;base64,BB==')
    store.redo('BTCUSDT')
    expect(store.get('BTCUSDT')).toHaveLength(1)
  })
})
