import { useState, type FormEvent } from 'react'
import type { AlertCondition, AlertEvent, PriceAlert } from '../data/alerts'
import { normaliseSymbol } from '../data/watchlistStore'
import { formatAdaptive } from '../lib/format'
import { Icon } from './Icon'
import './SidePanel.css'
import './AlertsPanel.css'

interface AlertsPanelProps {
  /** Dock width in pixels, driven by the resizer. */
  width?: number
  alerts: readonly PriceAlert[]
  events: readonly AlertEvent[]
  defaultSymbol: string
  currentPrice: number | null
  onCreate: (input: { symbol: string; condition: AlertCondition; price: number }) => void
  onRemove: (id: string) => void
  onSelectSymbol: (symbol: string) => void
  onClose: () => void
}

type View = 'alerts' | 'log'

const CONDITION_LABEL: Record<AlertCondition, string> = {
  crossing: 'Crossing',
  above: 'Above',
  below: 'Below',
}

const STATUS_LABEL: Record<PriceAlert['status'], string> = {
  active: 'Watching',
  triggered: 'Triggered',
  stopped: 'Stopped',
}

/** Alert list, event log and the create form, in the right-hand dock. */
export function AlertsPanel({
  width,
  alerts,
  events,
  defaultSymbol,
  currentPrice,
  onCreate,
  onRemove,
  onSelectSymbol,
  onClose,
}: AlertsPanelProps) {
  const [view, setView] = useState<View>('alerts')
  const [creating, setCreating] = useState(false)
  const [symbol, setSymbol] = useState(defaultSymbol)
  const [condition, setCondition] = useState<AlertCondition>('crossing')
  const [price, setPrice] = useState(currentPrice === null ? '' : String(currentPrice))
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const pair = normaliseSymbol(symbol)
    if (!pair) {
      setError('Enter a pair such as BTCUSDT')
      return
    }
    const target = Number(price)
    if (!Number.isFinite(target) || target <= 0) {
      setError('Enter a positive price')
      return
    }

    onCreate({ symbol: pair, condition, price: target })
    setCreating(false)
    setError(null)
  }

  return (
    <aside
      className="side-panel"
      aria-label="Alerts"
      style={width === undefined ? undefined : { flexBasis: width }}
    >
      <div className="panel-head panel-tabs-head">
        <div className="segmented" role="tablist" aria-label="Alerts or log">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'alerts'}
            className={view === 'alerts' ? 'is-active' : ''}
            onClick={() => setView('alerts')}
          >
            Alerts
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'log'}
            className={view === 'log' ? 'is-active' : ''}
            onClick={() => setView('log')}
          >
            Log
          </button>
        </div>
        <button
          type="button"
          className="panel-icon panel-close"
          title="Close panel"
          aria-label="Close alerts"
          onClick={onClose}
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="alert-toolbar">
        <button
          type="button"
          className="panel-icon"
          title="Create alert"
          aria-expanded={creating}
          onClick={() => {
            setCreating((current) => !current)
            setSymbol(defaultSymbol)
            setPrice(currentPrice === null ? '' : String(currentPrice))
            setError(null)
          }}
        >
          <Icon name="plus" size={18} />
        </button>
        <div className="alert-toolbar-right">
          <button type="button" className="panel-icon" aria-disabled="true" title="Search — not built yet">
            <Icon name="search" size={16} />
          </button>
          <button type="button" className="panel-icon" aria-disabled="true" title="More — not built yet">
            <Icon name="more" size={18} />
          </button>
        </div>
      </div>

      {creating && (
        <form className="alert-form" onSubmit={submit}>
          <div className="alert-form-row">
            <input
              value={symbol}
              onChange={(event) => setSymbol(event.target.value)}
              aria-label="Alert symbol"
              aria-describedby={error ? 'alert-form-error' : undefined}
              aria-invalid={error ? true : undefined}
              placeholder="BTCUSDT"
              spellCheck={false}
              autoComplete="off"
              maxLength={24}
            />
            <select
              value={condition}
              onChange={(event) => setCondition(event.target.value as AlertCondition)}
              aria-label="Alert condition"
            >
              <option value="crossing">Crossing</option>
              <option value="above">Above</option>
              <option value="below">Below</option>
            </select>
          </div>
          <div className="alert-form-row">
            <input
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              aria-label="Alert price"
              aria-describedby={error ? 'alert-form-error' : undefined}
              aria-invalid={error ? true : undefined}
              placeholder="60,000"
              inputMode="decimal"
            />
            <button type="submit">Create</button>
          </div>
          {error && (
            <p className="alert-error" id="alert-form-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}

      <div className="alert-list">
        {view === 'alerts' &&
          (alerts.length === 0 ? (
            <AlertEmpty message="No alerts triggered yet! You will see a list here when they do." />
          ) : (
            alerts.map((alert) => (
              <article key={alert.id} className="alert-row">
                <button
                  type="button"
                  className="alert-main"
                  onClick={() => onSelectSymbol(alert.symbol)}
                  aria-label={`Show ${alert.symbol}`}
                >
                  <span className="alert-title">
                    {alert.symbol} {CONDITION_LABEL[alert.condition].toLowerCase()}{' '}
                    {formatAdaptive(alert.price)}
                  </span>
                  <span className="alert-meta">
                    <span className="alert-symbol">{alert.symbol}</span>
                    <span className={`alert-status is-${alert.status}`}>
                      {STATUS_LABEL[alert.status]}
                    </span>
                    <span className="alert-time">
                      {formatAlertTime(alert.triggeredAt ?? alert.createdAt)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="alert-remove"
                  title="Delete alert"
                  aria-label="Delete alert"
                  onClick={() => onRemove(alert.id)}
                >
                  <Icon name="trash" size={14} />
                </button>
              </article>
            ))
          ))}

        {view === 'log' &&
          (events.length === 0 ? (
            <AlertEmpty message="No alert events yet. Triggered alerts will be logged here." />
          ) : (
            events.map((event) => (
              <article key={event.id} className="alert-row is-log">
                <div className="alert-main">
                  <span className="alert-title">
                    {event.symbol} {CONDITION_LABEL[event.condition].toLowerCase()}{' '}
                    {formatAdaptive(event.target)}
                  </span>
                  <span className="alert-meta">
                    <span className="alert-status is-triggered">
                      Fired at {formatAdaptive(event.price)}
                    </span>
                    <span className="alert-time">{formatAlertTime(event.time)}</span>
                  </span>
                </div>
              </article>
            ))
          ))}
      </div>
    </aside>
  )
}

function AlertEmpty({ message }: { message: string }) {
  return (
    <div className="alert-empty">
      <PalmTree />
      <p>{message}</p>
    </div>
  )
}

/** Original palm-tree mark for the empty state. */
function PalmTree() {
  return (
    <svg viewBox="0 0 64 64" width="76" height="76" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M30 52c0-10 1-17 3-24" />
        <path d="M33 28c-6-4-11-4-16-1 5-6 11-7 16-2" />
        <path d="M33 28c-5-7-10-9-16-8 5-5 12-4 17 3" />
        <path d="M33 28c1-8 5-12 11-13-2 6-6 10-11 13" />
        <path d="M33 28c6-4 12-4 17 1-6-2-12-2-17 1" />
        <path d="M10 52h44" />
        <path d="M22 52h20" />
      </g>
    </svg>
  )
}

function formatAlertTime(time: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(time)
}
