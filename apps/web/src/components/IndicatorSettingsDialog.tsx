import { useEffect, useState } from 'react'
import {
  MAX_PERIOD,
  MIN_PERIOD,
  withPeriod,
  type IndicatorSettings,
  type PeriodKey,
} from '../data/indicatorSettings'
import { Icon } from './Icon'
import './IndicatorSettingsDialog.css'

interface IndicatorSettingsDialogProps {
  settings: IndicatorSettings
  onChange: (settings: IndicatorSettings) => void
  onClose: () => void
}

interface Field {
  key: PeriodKey
  label: string
}

const ROWS: readonly { title: string; fields: readonly Field[] }[] = [
  { title: 'SMA', fields: [{ key: 'sma', label: 'Period' }] },
  { title: 'EMA', fields: [{ key: 'ema', label: 'Period' }] },
  { title: 'RSI', fields: [{ key: 'rsi', label: 'Period' }] },
  {
    title: 'MACD',
    fields: [
      { key: 'macdFast', label: 'Fast' },
      { key: 'macdSlow', label: 'Slow' },
      { key: 'macdSignal', label: 'Signal' },
    ],
  },
]

/** Period edits for every indicator; values commit on blur and save immediately. */
export function IndicatorSettingsDialog({
  settings,
  onChange,
  onClose,
}: IndicatorSettingsDialogProps) {
  const [fields, setFields] = useState<Record<PeriodKey, string>>(() => toFields(settings))

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  function commit(key: PeriodKey, value: string) {
    const next = withPeriod(settings, key, Number(value))
    setFields(toFields(next))
    if (next !== settings) onChange(next)
  }

  return (
    <div className="indicator-dialog-layer">
      <button
        type="button"
        className="indicator-dialog-backdrop"
        aria-label="Close indicator settings"
        tabIndex={-1}
        onClick={onClose}
      />
      <section
        className="indicator-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Indicator settings"
      >
        <header className="indicator-dialog-head">
          <Icon name="settings" size={17} />
          <h2>Indicator settings</h2>
          <button
            type="button"
            className="indicator-dialog-close"
            aria-label="Close indicator settings"
            onClick={onClose}
          >
            <Icon name="close" size={17} />
          </button>
        </header>

        <p className="indicator-dialog-hint">
          Periods apply to every chart pane and are saved for next time.
        </p>

        <div className="indicator-dialog-body">
          {ROWS.map((row) => (
            <div key={row.title} className="indicator-setting-row">
              <span className="indicator-setting-name">{row.title}</span>
              <div className="indicator-setting-fields">
                {row.fields.map((field) => (
                  <label key={field.key} className="indicator-setting-field">
                    <span>{field.label}</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={MIN_PERIOD}
                      max={MAX_PERIOD}
                      value={fields[field.key]}
                      aria-label={`${row.title} ${field.label.toLowerCase()}`}
                      onChange={(event) =>
                        setFields((current) => ({ ...current, [field.key]: event.target.value }))
                      }
                      onBlur={(event) => commit(field.key, event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur()
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p className="indicator-dialog-note">Volume has no periods to configure.</p>
      </section>
    </div>
  )
}

function toFields(settings: IndicatorSettings): Record<PeriodKey, string> {
  return {
    sma: String(settings.sma.period),
    ema: String(settings.ema.period),
    rsi: String(settings.rsi.period),
    macdFast: String(settings.macd.fast),
    macdSlow: String(settings.macd.slow),
    macdSignal: String(settings.macd.signal),
  }
}
