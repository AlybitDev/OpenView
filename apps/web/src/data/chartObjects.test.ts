import { describe, expect, it } from 'vitest'
import { chartObjects, drawingLabel } from './chartObjects.ts'
import type { Drawing } from '../chart/drawings.ts'

const drawing: Drawing = {
  id: 'd1',
  kind: 'trendline',
  points: [
    { index: 0, price: 100 },
    { index: 5, price: 110 },
  ],
  color: '#f0b90b',
}

describe('chartObjects', () => {
  it('starts with the series and volume rows', () => {
    const objects = chartObjects({
      symbol: 'BTCUSDT',
      interval: '15m',
      base: 'BTC',
      exchangeLabel: 'Binance',
      overlays: [],
      drawings: [],
    })
    expect(objects.map((object) => object.label)).toEqual(['BTCUSDT · Binance, 15m', 'Vol · BTC'])
    expect(objects[0]?.kind).toBe('series')
  })

  it('uses the active exchange in the series row', () => {
    const objects = chartObjects({
      symbol: 'BTCUSDT',
      interval: '15m',
      base: 'BTC',
      exchangeLabel: 'Binance.US',
      overlays: [],
      drawings: [],
    })
    expect(objects[0]?.label).toBe('BTCUSDT · Binance.US, 15m')
  })

  it('adds indicators with their colour', () => {
    const objects = chartObjects({
      symbol: 'ETHUSDT',
      interval: '1h',
      base: 'ETH',
      exchangeLabel: 'Binance',
      overlays: [{ id: 'sma20', label: 'SMA 20', color: '#58a6ff' }],
      drawings: [],
    })
    expect(objects[2]).toMatchObject({ kind: 'indicator', label: 'SMA 20', color: '#58a6ff' })
  })

  it('lists drawings last and keeps the id for deletion', () => {
    const objects = chartObjects({
      symbol: 'BTCUSDT',
      interval: '15m',
      base: 'BTC',
      exchangeLabel: 'Binance',
      overlays: [],
      drawings: [drawing],
    })
    expect(objects.at(-1)).toMatchObject({
      kind: 'drawing',
      label: 'Trend line',
      drawingId: 'd1',
      color: '#f0b90b',
    })
  })

  it('names every drawing kind', () => {
    expect(drawingLabel('fibonacci')).toBe('Fib retracement')
    expect(drawingLabel('parallel-channel')).toBe('Parallel channel')
    expect(drawingLabel('flat-top-bottom')).toBe('Flat top/bottom')
    expect(drawingLabel('disjoint-channel')).toBe('Disjoint channel')
    expect(drawingLabel('pitchfork')).toBe('Pitchfork')
    expect(drawingLabel('schiff-pitchfork')).toBe('Schiff pitchfork')
    expect(drawingLabel('regression-trend')).toBe('Regression trend')
    expect(drawingLabel('horizontal')).toBe('Horizontal line')
    expect(drawingLabel('horizontal-ray')).toBe('Horizontal ray')
    expect(drawingLabel('vertical')).toBe('Vertical line')
  })
})
