import { describe, expect, it } from 'vitest'
import {
  defaultIndicatorSettings,
  indicatorLabel,
  loadIndicatorSettings,
  saveIndicatorSettings,
  toggleIndicator,
  withPeriod,
  type StorageLike,
} from './indicatorSettings.ts'

function memoryStorage(seed: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
  }
}

describe('indicator settings storage', () => {
  it('returns the defaults when nothing is saved', () => {
    expect(loadIndicatorSettings(memoryStorage())).toEqual(defaultIndicatorSettings())
  })

  it('round-trips every setting', () => {
    const storage = memoryStorage()
    const settings = defaultIndicatorSettings()
    settings.rsi = { enabled: true, period: 9 }
    settings.macd = { enabled: true, fast: 8, slow: 21, signal: 5 }
    saveIndicatorSettings(storage, settings)
    expect(loadIndicatorSettings(storage)).toEqual(settings)
  })

  it('merges partial saves over the defaults', () => {
    const loaded = loadIndicatorSettings(
      memoryStorage({ 'openview:indicators': '{"sma":{"enabled":true,"period":10}}' }),
    )
    expect(loaded.sma).toEqual({ enabled: true, period: 10 })
    expect(loaded.ema).toEqual(defaultIndicatorSettings().ema)
    expect(loaded.volume.enabled).toBe(true)
  })

  it('rejects out-of-range and non-integer periods', () => {
    const loaded = loadIndicatorSettings(
      memoryStorage({
        'openview:indicators':
          '{"sma":{"period":0},"ema":{"period":401},"rsi":{"period":2.5},"macd":{"fast":-4}}',
      }),
    )
    const fallback = defaultIndicatorSettings()
    expect(loaded.sma.period).toBe(fallback.sma.period)
    expect(loaded.ema.period).toBe(fallback.ema.period)
    expect(loaded.rsi.period).toBe(fallback.rsi.period)
    expect(loaded.macd.fast).toBe(fallback.macd.fast)
  })

  it('survives corrupt JSON and a broken storage', () => {
    expect(loadIndicatorSettings(memoryStorage({ 'openview:indicators': '{nope' }))).toEqual(
      defaultIndicatorSettings(),
    )
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    }
    expect(loadIndicatorSettings(blocked)).toEqual(defaultIndicatorSettings())
    expect(() => saveIndicatorSettings(blocked, defaultIndicatorSettings())).not.toThrow()
  })
})

describe('indicator setting edits', () => {
  it('toggles one indicator without touching the others', () => {
    const settings = defaultIndicatorSettings()
    const next = toggleIndicator(settings, 'rsi')
    expect(next.rsi.enabled).toBe(true)
    expect(settings.rsi.enabled).toBe(false)
    expect(next.macd).toEqual(settings.macd)
  })

  it('applies valid periods to the right field', () => {
    const settings = defaultIndicatorSettings()
    const next = withPeriod(withPeriod(settings, 'macdFast', 7), 'sma', 30)
    expect(next.macd.fast).toBe(7)
    expect(next.sma.period).toBe(30)
    expect(next.macd.slow).toBe(26)
  })

  it('ignores invalid periods', () => {
    const settings = defaultIndicatorSettings()
    expect(withPeriod(settings, 'rsi', 0)).toBe(settings)
    expect(withPeriod(settings, 'rsi', 401)).toBe(settings)
    expect(withPeriod(settings, 'rsi', 1.5)).toBe(settings)
  })

  it('labels menu rows with the live periods', () => {
    const settings = defaultIndicatorSettings()
    expect(indicatorLabel(settings, 'sma')).toBe('SMA 20')
    expect(indicatorLabel(settings, 'macd')).toBe('MACD 12 26 9')
    expect(indicatorLabel(withPeriod(settings, 'rsi', 7), 'rsi')).toBe('RSI 7')
    expect(indicatorLabel(settings, 'volume')).toBe('Volume')
  })
})
