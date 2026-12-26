import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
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
  { title: 'Bollinger', fields: [{ key: 'bb', label: 'Period' }] },
  { title: 'Stochastic', fields: [{ key: 'stoch', label: 'Period' }] },
  { title: 'ATR', fields: [{ key: 'atr', label: 'Period' }] },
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
  const dialogRef = useRef<HTMLElement>(null)

  useEffect(() => {
    // The trigger menu item is gone, so park focus on the dialog itself; Tab
    // then reaches the close button and the period fields in order.
    dialogRef.current?.focus()
  }, [])

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  // aria-modal only changes the accessibility tree, so keep Tab inside too.
  function trapTab(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Tab') return
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select, textarea, [href]',
    )
    const items = focusable ? [...focusable] : []
    const first = items[0]
    const last = items[items.length - 1]
    if (!first || !last) return

    const active = document.activeElement
    const atStart = active === first || active === dialogRef.current
    if (event.shiftKey && atStart) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  function commit(key: PeriodKey, value: string) {
    const next = withPeriod(settings, key, Number(value))
    setFields(toFields(next))
    if (next !== settings) onChange(next)
  }

  return (
    <div className="indicator-dialog-layer">
      <div
        className="indicator-dialog-backdrop"
        role="presentation"
        aria-hidden="true"
        onClick={onClose}
      />
      <section
        className="indicator-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Indicator settings"
        ref={dialogRef}
        tabIndex={-1}
        onKeyDown={trapTab}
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

        <p className="indicator-dialog-note">Volume and VWAP have no periods to configure.</p>
      </section>
    </div>
  )
}

function toFields(settings: IndicatorSettings): Record<PeriodKey, string> {
  return {
    sma: String(settings.sma.period),
    ema: String(settings.ema.period),
    bb: String(settings.bb.period),
    rsi: String(settings.rsi.period),
    stoch: String(settings.stoch.period),
    atr: String(settings.atr.period),
    macdFast: String(settings.macd.fast),
    macdSlow: String(settings.macd.slow),
    macdSignal: String(settings.macd.signal),
  }
}
