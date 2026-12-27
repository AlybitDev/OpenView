import { describe, expect, it } from 'vitest'
import {
  addIndicator,
  defaultIndicatorSettings,
  loadIndicatorSettings,
  MAX_INDICATORS,
  removeIndicator,
  saveIndicatorSettings,
  updateIndicator,
  type IndicatorSettings,
  type StorageLike,
} from './indicatorSettings.ts'

function memoryStorage(saved?: string): StorageLike {
  const data = new Map(saved === undefined ? [] : [['openview:indicators', saved]])
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

describe('indicator list', () => {
  it('keeps several copies with their own ids, settings and colours', () => {
    let list = addIndicator(addIndicator([], 'ema', { params: { period: 20 } }), 'ema', { params: { period: 200 } })
    expect(list.map((i) => [i.id, i.params.period])).toEqual([
      ['ema-1', 20],
      ['ema-2', 200],
    ])
    expect(list[0]?.color).not.toBe(list[1]?.color)
    list = updateIndicator(removeIndicator(list, 'ema-1'), 'ema-2', { params: { period: 0 }, color: 'red' })
    expect(list).toEqual([expect.objectContaining({ params: { period: 200 } })])
    expect(addIndicator(list, 'ema').map((i) => i.id)).toEqual(['ema-2', 'ema-1'])
  })

  it('stops at the limit', () => {
    let list: IndicatorSettings = []
    for (let i = 0; i < MAX_INDICATORS + 3; i += 1) list = addIndicator(list, 'sma')
    expect(list).toHaveLength(MAX_INDICATORS)
  })
})

describe('indicator storage', () => {
  it('round-trips the list, including an emptied one', () => {
    for (const list of [addIndicator(defaultIndicatorSettings(), 'macd', { params: { fast: 8 } }), []]) {
      const storage = memoryStorage()
      saveIndicatorSettings(storage, list)
      expect(loadIndicatorSettings(storage)).toEqual(list)
    }
  })

  it('carries over the settings of the previous version', () => {
    const old = '{"sma":{"enabled":true,"period":10},"rsi":{"enabled":false},"macd":{"enabled":true,"fast":8}}'
    expect(loadIndicatorSettings(memoryStorage(old)).map((i) => [i.type, i.params])).toEqual([
      ['sma', { period: 10 }],
      ['macd', { fast: 8, slow: 26, signal: 9 }],
      ['volume', {}],
    ])
  })

  it('drops unknown entries and survives corrupt data', () => {
    const saved = '[null,{"type":"nope"},{"type":"rsi","id":"mine","params":{"period":2.5}}]'
    expect(loadIndicatorSettings(memoryStorage(saved))).toEqual([
      expect.objectContaining({ id: 'mine', params: { period: 14 } }),
    ])
    expect(loadIndicatorSettings(memoryStorage('{nope'))).toEqual(defaultIndicatorSettings())
  })
})
