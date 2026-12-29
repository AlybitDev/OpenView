import { describe, expect, it } from 'vitest'
import { newDrawing } from '../chart/drawing/registry'
import { pointedDrawing, pointedRange } from './pointing'

const bar = (time: number, open: number, close: number) => ({ time, open, close, high: close + 1, low: open - 1, volume: 10 })
const candles = [bar(0, 100, 101), bar(3_600_000, 101, 108), bar(7_200_000, 108, 110)]

describe('pointing at the chart', () => {
  it('sums up the bars, whichever way they were dragged', () => {
    const pointed = pointedRange('BTCUSDT', '1h', candles, 2, 1)
    expect(pointed?.label).toContain('BTCUSDT 1h · 2 bars')
    expect(pointed?.context).toContain('Open 101, high 111, low 100, close 110, change 8.91%, volume 20')
    expect(pointed?.context).toContain('end_time 7200000')
  })

  it('copes with more bars than a call takes arguments', () => {
    const many = Array.from({ length: 200_000 }, (_, i) => bar(i, 100, 101))
    expect(pointedRange('BTCUSDT', '1m', many, 0, many.length - 1)?.context).toContain('200000 bars')
  })

  it('has nothing to say about an empty chart', () => {
    expect(pointedRange('BTCUSDT', '1h', [], 0, 0)).toBeNull()
  })

  it('names a drawing and its points', () => {
    const drawing = newDrawing('horizontal', [{ time: 0, price: 99 }], 'abc')
    expect(pointedDrawing('ETHUSDT', '4h', drawing).context).toContain('id abc on the ETHUSDT 4h chart. Its points: 99 at')
  })
})
