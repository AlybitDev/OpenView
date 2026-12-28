import type { Candle } from './types'
import { describe, expect, it } from 'vitest'
import { barsIn, volumeBars, darkTheme, renderChart } from './render.ts'
import { studyLayout } from './layout.ts'

const plot = { x: 0, y: 0, width: 100, height: 100 }

function candle(partial: Partial<Candle> = {}): Candle {
  return { time: 0, open: 100, high: 110, low: 90, close: 105, volume: 10, ...partial }
}

describe('volume overlay', () => {
  const bar = { time: 0, open: 100, high: 120, low: 90, close: 111, volume: 5 }
  const volume = { id: 'volume' as const, label: 'Volume', color: '#000', values: [5], bars: true, onPrice: true }
  const rsi = { id: 'rsi' as const, label: 'RSI 14', color: '#111', values: [50] }

  /** The rectangles filled with the rising colour, i.e. the volume bars here. */
  function volumeRects(studies: (typeof volume | typeof rsi)[]) {
    const rects: { y: number; height: number }[] = []
    const texts: string[] = []
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, name: string) => {
        if (name in target) return target[name]
        if (name === 'fillText') return (text: string) => texts.push(text)
        if (name === 'fillRect') {
          return (_x: number, y: number, _width: number, height: number) => {
            if (target.globalAlpha === 0.5 && target.fillStyle === darkTheme.up) rects.push({ y, height })
          }
        }
        return () => ({ width: 10, addColorStop: () => {} })
      },
    }) as unknown as CanvasRenderingContext2D
    const plot = { x: 0, y: 0, width: 330, height: 270 }
    renderChart(ctx, {
      width: 400,
      height: 300,
      plot,
      candles: [bar],
      from: 0,
      to: 1,
      extent: { min: 80, max: 130 },
      priceTicks: [],
      timeTicks: [],
      chartType: 'line',
      studies,
      theme: darkTheme,
    })
    const main = studyLayout(plot, studies.filter((study) => study.id !== 'volume').length).main
    return { rects, texts, foot: main.y + main.height }
  }

  it('sits at the foot of the price pane only when enabled', () => {
    expect(volumeRects([]).rects).toEqual([])
    const { rects, foot } = volumeRects([volume])
    expect(rects.map((rect) => rect.y + rect.height)).toEqual([foot])
  })

  it('stays in the price pane while RSI keeps its own', () => {
    const { rects, texts, foot } = volumeRects([rsi, volume])
    expect(foot).toBeLessThan(270)
    expect(rects.map((rect) => rect.y + rect.height)).toEqual([foot])
    expect(texts).toContain('RSI 14')
  })
})

describe('live price tag', () => {
  it('reads the real last bar when the series is restyled', () => {
    const texts: string[] = []
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, name: string) => {
        if (name in target) return target[name]
        if (name === 'fillText') return (text: string) => texts.push(text)
        return () => ({ width: 10, addColorStop: () => {} })
      },
    }) as unknown as CanvasRenderingContext2D
    const bar = { time: 0, open: 100, high: 120, low: 90, close: 111, volume: 1 }
    renderChart(ctx, {
      width: 400,
      height: 300,
      plot: { x: 0, y: 0, width: 330, height: 270 },
      candles: [{ ...bar, close: 105.5 }],
      lastBar: bar,
      from: 0,
      to: 1,
      extent: { min: 80, max: 130 },
      priceTicks: [],
      timeTicks: [],
      theme: darkTheme,
    })
    expect(texts.some((text) => text.includes('111'))).toBe(true)
    expect(texts.some((text) => text.includes('105'))).toBe(false)
  })
})

describe('volumeBars', () => {
  it('scales the tallest bar to the pane and keeps the rest proportional', () => {
    const candles = [
      candle({ volume: 10 }),
      candle({ volume: 20 }),
      candle({ volume: 40 }),
    ]
    const bars = volumeBars(candles, 0, 3, plot, 50)

    expect(bars.map((bar) => bar.height)).toEqual([12, 24, 48])
    expect(bars.every((bar) => bar.y + bar.height === plot.y + plot.height)).toBe(true)
  })

  it('marks direction from the candle body', () => {
    const bars = volumeBars(
      [candle({ open: 100, close: 99 }), candle({ open: 100, close: 101 })],
      0,
      2,
      plot,
      40,
    )
    expect(bars.map((bar) => bar.up)).toEqual([false, true])
  })

  it('draws nothing when there is no volume', () => {
    expect(volumeBars([candle({ volume: 0 })], 0, 1, plot, 40)).toEqual([])
    expect(volumeBars([], 0, 0, plot, 40)).toEqual([])
  })

  it('skips indices outside the candle array', () => {
    expect(volumeBars([candle()], 0, 5, plot, 40)).toHaveLength(1)
  })

  it('keeps a minimum one-pixel bar', () => {
    const bars = volumeBars([candle({ volume: 1 }), candle({ volume: 1000 })], 0, 2, plot, 40)
    expect(bars[0]?.height).toBe(1)
  })
})

describe('barsIn', () => {
  it('covers partly visible bars and stays inside the data', () => {
    expect(barsIn(-3.5, 2.2, 10)).toEqual({ first: 0, end: 3 })
    expect(barsIn(7.6, 14, 10)).toEqual({ first: 7, end: 10 })
  })
})
