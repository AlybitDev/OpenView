/** The indicators the chart can enable, and their saved configuration. */
export type IndicatorId = 'sma' | 'ema' | 'rsi' | 'macd' | 'volume'

export interface IndicatorSettings {
  sma: { enabled: boolean; period: number }
  ema: { enabled: boolean; period: number }
  rsi: { enabled: boolean; period: number }
  macd: { enabled: boolean; fast: number; slow: number; signal: number }
  volume: { enabled: boolean }
}

/** Named period inputs, shared by the dialog and the storage sanitiser. */
export type PeriodKey = 'sma' | 'ema' | 'rsi' | 'macdFast' | 'macdSlow' | 'macdSignal'

export const MIN_PERIOD = 1
export const MAX_PERIOD = 400

const STORAGE_KEY = 'openview:indicators'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function defaultIndicatorSettings(): IndicatorSettings {
  return {
    sma: { enabled: false, period: 20 },
    ema: { enabled: false, period: 50 },
    rsi: { enabled: false, period: 14 },
    macd: { enabled: false, fast: 12, slow: 26, signal: 9 },
    volume: { enabled: true },
  }
}

function readPeriod(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_PERIOD && value <= MAX_PERIOD
    ? value
    : fallback
}

function readEnabled(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Saved settings merged over the defaults; unreadable values fall back. */
export function loadIndicatorSettings(storage: StorageLike): IndicatorSettings {
  const fallback = defaultIndicatorSettings()

  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return fallback

    const body = parsed as Partial<Record<IndicatorId, Record<string, unknown>>>
    const sma: Record<string, unknown> = body.sma ?? {}
    const ema: Record<string, unknown> = body.ema ?? {}
    const rsi: Record<string, unknown> = body.rsi ?? {}
    const macd: Record<string, unknown> = body.macd ?? {}

    return {
      sma: {
        enabled: readEnabled(sma.enabled, fallback.sma.enabled),
        period: readPeriod(sma.period, fallback.sma.period),
      },
      ema: {
        enabled: readEnabled(ema.enabled, fallback.ema.enabled),
        period: readPeriod(ema.period, fallback.ema.period),
      },
      rsi: {
        enabled: readEnabled(rsi.enabled, fallback.rsi.enabled),
        period: readPeriod(rsi.period, fallback.rsi.period),
      },
      macd: {
        enabled: readEnabled(macd.enabled, fallback.macd.enabled),
        fast: readPeriod(macd.fast, fallback.macd.fast),
        slow: readPeriod(macd.slow, fallback.macd.slow),
        signal: readPeriod(macd.signal, fallback.macd.signal),
      },
      volume: { enabled: readEnabled(body.volume?.enabled, fallback.volume.enabled) },
    }
  } catch {
    return fallback
  }
}

export function saveIndicatorSettings(storage: StorageLike, settings: IndicatorSettings): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Quota or private mode: the current session keeps its settings.
  }
}

export function browserIndicatorStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** Flip one indicator on or off without touching the others. */
export function toggleIndicator(settings: IndicatorSettings, id: IndicatorId): IndicatorSettings {
  switch (id) {
    case 'sma':
      return { ...settings, sma: { ...settings.sma, enabled: !settings.sma.enabled } }
    case 'ema':
      return { ...settings, ema: { ...settings.ema, enabled: !settings.ema.enabled } }
    case 'rsi':
      return { ...settings, rsi: { ...settings.rsi, enabled: !settings.rsi.enabled } }
    case 'macd':
      return { ...settings, macd: { ...settings.macd, enabled: !settings.macd.enabled } }
    case 'volume':
      return { ...settings, volume: { enabled: !settings.volume.enabled } }
  }
}

/** Apply one period field, ignoring values outside the supported range. */
export function withPeriod(
  settings: IndicatorSettings,
  key: PeriodKey,
  value: number,
): IndicatorSettings {
  if (!Number.isInteger(value) || value < MIN_PERIOD || value > MAX_PERIOD) return settings

  switch (key) {
    case 'sma':
      return { ...settings, sma: { ...settings.sma, period: value } }
    case 'ema':
      return { ...settings, ema: { ...settings.ema, period: value } }
    case 'rsi':
      return { ...settings, rsi: { ...settings.rsi, period: value } }
    case 'macdFast':
      return { ...settings, macd: { ...settings.macd, fast: value } }
    case 'macdSlow':
      return { ...settings, macd: { ...settings.macd, slow: value } }
    case 'macdSignal':
      return { ...settings, macd: { ...settings.macd, signal: value } }
  }
}

/** Menu label for an indicator, with its current periods. */
export function indicatorLabel(settings: IndicatorSettings, id: IndicatorId): string {
  switch (id) {
    case 'sma':
      return `SMA ${settings.sma.period}`
    case 'ema':
      return `EMA ${settings.ema.period}`
    case 'rsi':
      return `RSI ${settings.rsi.period}`
    case 'macd':
      return `MACD ${settings.macd.fast} ${settings.macd.slow} ${settings.macd.signal}`
    case 'volume':
      return 'Volume'
  }
}
