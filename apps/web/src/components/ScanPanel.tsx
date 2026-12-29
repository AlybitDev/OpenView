import { INTERVALS, isInterval } from '@openview/shared'
import { useState, useSyncExternalStore, type ReactElement } from 'react'
import { scanWatchlist } from '../data/scanRunner'
import { dayOf, scanDue, scanStore } from '../data/scanStore'
import type { Scan } from '../data/scan'
import { formatPercent } from '../lib/format'
import { CoinLogo } from './CoinLogo'
import { Icon } from './Icon'
import './ScanPanel.css'

interface ScanPanelProps {
  symbols: readonly string[]
  onOpen: (symbol: string, interval: Scan['interval']) => void
  /** Absent while no model can answer. */
  onAsk?: (scan: Scan) => void
}

const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** One button that checks every followed market and lists those worth a look. */
export function ScanPanel({ symbols, onOpen, onAsk }: ScanPanelProps): ReactElement {
  const { interval, daily, last } = useSyncExternalStore(scanStore.subscribe, scanStore.get)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(true)

  async function scan() {
    setBusy(true)
    setOpen(true)
    try {
      await scanWatchlist(symbols, interval)
    } finally {
      setBusy(false)
    }
  }

  function schedule(time: string | null) {
    const now = new Date()
    // A time already past today starts tomorrow, not this instant.
    scanStore.update({ daily: time, ranOn: scanDue({ daily: time, ranOn: null }, now) ? dayOf(now) : null })
  }

  return (
    <section className="scan" aria-label="Watchlist scan">
      <div className="scan-bar">
        <button type="button" className="scan-run" disabled={busy || symbols.length === 0} onClick={() => void scan()}>
          <Icon name="search" size={14} />
          {busy ? 'Scanning…' : 'Scan'}
        </button>
        <select
          aria-label="Scan interval"
          value={interval}
          onChange={(event) => {
            if (isInterval(event.target.value)) scanStore.update({ interval: event.target.value })
          }}
        >
          {INTERVALS.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
        <label title="Runs while OpenView is open in a browser">
          <input
            type="checkbox"
            checked={daily !== null}
            onChange={(event) => schedule(event.target.checked ? '09:00' : null)}
          />
          Daily
        </label>
        {daily !== null && (
          <input
            type="time"
            aria-label="Time of the daily scan"
            value={daily}
            onChange={(event) => event.target.value && schedule(event.target.value)}
          />
        )}
      </div>
      {daily !== null && <p className="scan-note">Runs while OpenView is open; a missed scan runs when you next open it.</p>}

      {last && (
        <>
          <button type="button" className="scan-summary" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? 'chevronDown' : 'chevronUp'} size={12} />
            {last.results.length} of {last.scanned} worth a look · {last.interval} · {when.format(last.time)}
          </button>
          {open && (
            <ul>
              {last.results.map((result) => (
                <li key={result.symbol}>
                  <button type="button" onClick={() => onOpen(result.symbol, last.interval)}>
                    <span className="scan-head">
                      <CoinLogo symbol={result.symbol} className="coin-dot" />
                      <b>{result.symbol}</b>
                      <span className={result.change < 0 ? 'is-down' : 'is-up'}>{formatPercent(result.change)}</span>
                    </span>
                    <span className="scan-reasons">{result.reasons.join(' · ')}</span>
                  </button>
                </li>
              ))}
              {last.results.length === 0 && <li className="scan-note">Nothing stands out right now.</li>}
              {last.failed.length > 0 && <li className="scan-note">Could not read {last.failed.join(', ')}.</li>}
              {onAsk && last.results.length > 0 && (
                <li>
                  <button type="button" className="scan-ask" onClick={() => onAsk(last)}>
                    <Icon name="chat" size={13} /> Ask the assistant which matter
                  </button>
                </li>
              )}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
