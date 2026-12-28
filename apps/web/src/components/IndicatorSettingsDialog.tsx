import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import {
  definition,
  INDICATOR_GROUPS,
  indicatorLabel,
  searchIndicators,
  type Indicator,
} from '../chart/indicatorCatalog'
import {
  addIndicator,
  MAX_INDICATORS,
  removeIndicator,
  updateIndicator,
  type IndicatorSettings,
} from '../data/indicatorSettings'
import { Icon } from './Icon'
import './IndicatorSettingsDialog.css'

interface IndicatorSettingsDialogProps {
  settings: IndicatorSettings
  onChange: (settings: IndicatorSettings) => void
  onClose: () => void
}

/** Search and add indicators, and set up the ones on the chart. */
export function IndicatorSettingsDialog({
  settings,
  onChange,
  onClose,
}: IndicatorSettingsDialogProps): ReactElement {
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLElement>(null)
  const matches = searchIndicators(query)
  const full = settings.length >= MAX_INDICATORS

  useEffect(() => {
    // Typing should search straight away, except where it would raise a keyboard.
    if (window.matchMedia('(pointer: fine)').matches) searchRef.current?.focus()
    else dialogRef.current?.focus()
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
    const items = [
      ...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])') ?? []),
    ]
    const first = items[0]
    const last = items.at(-1)
    if (!first || !last) return
    const active = document.activeElement
    if (event.shiftKey && (active === first || active === dialogRef.current)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && active === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="indicator-dialog-layer">
      <div className="indicator-dialog-backdrop" role="presentation" aria-hidden="true" onClick={onClose} />
      <section
        className="indicator-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Indicators"
        ref={dialogRef}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        <header className="indicator-dialog-head">
          <Icon name="indicator" size={17} />
          <h2>Indicators</h2>
          <button type="button" className="indicator-dialog-close" aria-label="Close indicators" onClick={onClose}>
            <Icon name="close" size={17} />
          </button>
        </header>

        <input
          ref={searchRef}
          className="indicator-search"
          type="search"
          value={query}
          placeholder="Search indicators"
          aria-label="Search indicators"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            const [first] = matches
            if (event.key === 'Enter' && first && query) onChange(addIndicator(settings, first))
          }}
        />

        <div className="indicator-columns">
          <div className="indicator-catalog">
            {INDICATOR_GROUPS.map((group) => {
              const types = matches.filter((type) => definition(type).group === group)
              if (types.length === 0) return null
              return (
                <div key={group}>
                  <h3>{group}</h3>
                  {types.map((type) => {
                    const count = settings.filter((indicator) => indicator.type === type).length
                    return (
                      <button
                        key={type}
                        type="button"
                        className="indicator-add"
                        disabled={full}
                        onClick={() => onChange(addIndicator(settings, type))}
                      >
                        <span>{definition(type).name}</span>
                        {count > 0 && <b aria-label={`${count} on the chart`}>{count}</b>}
                        <Icon name="plus" size={14} />
                      </button>
                    )
                  })}
                </div>
              )
            })}
            {matches.length === 0 && <p className="indicator-dialog-note">Nothing matches “{query}”.</p>}
          </div>

          <div className="indicator-active">
            <h3>On the chart ({settings.length})</h3>
            {settings.length === 0 && <p className="indicator-dialog-note">Pick an indicator to add it.</p>}
            {settings.map((indicator) => (
              <ActiveIndicator
                key={indicator.id}
                indicator={indicator}
                settings={settings}
                onChange={onChange}
                // The focused button goes with its row; keep focus in the dialog.
                onRemoved={() => dialogRef.current?.focus()}
              />
            ))}
            {full && <p className="indicator-dialog-note">The chart holds {MAX_INDICATORS}. Remove one to add more.</p>}
          </div>
        </div>
      </section>
    </div>
  )
}

function ActiveIndicator({
  indicator,
  settings,
  onChange,
  onRemoved,
}: {
  indicator: Indicator
  settings: IndicatorSettings
  onChange: (settings: IndicatorSettings) => void
  onRemoved: () => void
}): ReactElement {
  const label = indicatorLabel(indicator)
  return (
    <div className="indicator-setting-row">
      <div className="indicator-setting-head">
        <input
          type="color"
          value={indicator.color}
          aria-label={`${label} colour`}
          onChange={(event) => onChange(updateIndicator(settings, indicator.id, { color: event.target.value }))}
        />
        <span className="indicator-setting-name">{label}</span>
        <button
          type="button"
          className="indicator-dialog-close"
          aria-label={`Remove ${label}`}
          onClick={() => {
            onChange(removeIndicator(settings, indicator.id))
            onRemoved()
          }}
        >
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="indicator-setting-fields">
        {definition(indicator.type).params.map((param) => (
          <label key={param.key} className="indicator-setting-field">
            <span>{param.label}</span>
            {/* Keyed by the value, so a change made elsewhere shows here. */}
            <input
              key={indicator.params[param.key]}
              type="number"
              inputMode={param.integer ? 'numeric' : 'decimal'}
              min={param.min}
              max={param.max}
              step={param.integer ? 1 : 'any'}
              defaultValue={indicator.params[param.key]}
              aria-label={`${label} ${param.label.toLowerCase()}`}
              onBlur={(event) => {
                const value = Number(event.target.value)
                const next = updateIndicator(settings, indicator.id, { params: { [param.key]: value } })
                onChange(next)
                event.target.value = String(next.find((i) => i.id === indicator.id)?.params[param.key])
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
          </label>
        ))}
      </div>
    </div>
  )
}
