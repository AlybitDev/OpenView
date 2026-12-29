import { useState, useSyncExternalStore, type ReactElement } from 'react'
import { formatAdaptive, formatSignedPrice } from '../lib/format'
import { journalStats, widenedStops, type Trade } from '../trading/journal'
import { journalStore } from '../trading/journalStore'
import { Icon } from './Icon'
import './JournalTab.css'

const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** `null` asks about the whole journal. */
export type ReviewRequest = (trade: Trade | null) => void

function TradeCard({ trade, onReview }: { trade: Trade; onReview?: ReviewRequest }): ReactElement {
  const [enlarged, setEnlarged] = useState(false)
  const widened = widenedStops(trade)
  const open = trade.closedAt === undefined
  const levels = trade.stops.map((move) => (move.price === null ? 'none' : formatAdaptive(move.price)))
  return (
    <li className={enlarged ? 'journal-trade is-enlarged' : 'journal-trade'}>
      {trade.image && (
        <button type="button" className="journal-image" aria-expanded={enlarged} onClick={() => setEnlarged(!enlarged)}>
          <img src={trade.image} alt={`${trade.symbol} chart at the entry`} />
        </button>
      )}
      <div className="journal-facts">
        <p>
          <strong>{trade.symbol}</strong>
          <span className={trade.side === 'long' ? 'is-up' : 'is-down'}>{trade.side === 'long' ? 'Long' : 'Short'}</span>
          {trade.mode === 'replay' && <span className="journal-tag">Practice</span>}
          <b className={trade.pnl > 0 ? 'is-up' : trade.pnl < 0 ? 'is-down' : ''}>
            {open ? 'Open' : formatSignedPrice(trade.pnl)}
          </b>
        </p>
        <p className="journal-dim">
          {when.format(trade.openedAt)} · in {formatAdaptive(trade.entry)}
          {trade.exit !== undefined && ` · out ${formatAdaptive(trade.exit)}`}
          {trade.exitReason && ` (${trade.exitReason.replace('-', ' ')})`}
        </p>
        <p className={widened > 0 ? 'is-down' : 'journal-dim'}>
          {levels.length === 0 ? 'No stop loss' : `Stop ${levels.join(' → ')}`}
          {widened > 0 && ' · moved further away'}
        </p>
        <textarea
          rows={2}
          maxLength={500}
          aria-label={`Reason for the ${trade.symbol} trade`}
          placeholder="Why did you take it?"
          defaultValue={trade.reason ?? ''}
          key={trade.reason ?? ''}
          onBlur={(event) => {
            if (event.target.value !== (trade.reason ?? '')) journalStore.note(trade.id, event.target.value)
          }}
          // The chart reads letters and arrows as shortcuts.
          onKeyDown={(event) => event.stopPropagation()}
        />
      </div>
      <div className="journal-actions">
        {onReview && (
          <button type="button" onClick={() => onReview(trade)}>
            <Icon name="chat" size={13} /> Review
          </button>
        )}
        <button type="button" aria-label={`Delete the ${trade.symbol} entry`} title="Delete" onClick={() => journalStore.remove(trade.id)}>
          <Icon name="trash" size={13} />
        </button>
      </div>
    </li>
  )
}

/** Every trade with its picture and reason, and the habits they add up to. */
export function JournalTab({ onReview }: { onReview?: ReviewRequest }): ReactElement {
  const trades = useSyncExternalStore(journalStore.subscribe, journalStore.get)
  if (trades.length === 0) {
    return <p className="account-empty">Your trades are written down here, with a picture of the chart and your reason.</p>
  }
  const stats = journalStats(trades)
  return (
    <div className="journal">
      <div className="journal-summary">
        {stats.trades > 0 && (
          <p>
            {stats.trades} closed · {Math.round(stats.winRate)}% won ·{' '}
            <span className={stats.pnl >= 0 ? 'is-up' : 'is-down'}>{formatSignedPrice(stats.pnl)}</span>
          </p>
        )}
        {stats.observations.map((observation) => (
          <p key={observation} className="journal-habit">
            {observation}
          </p>
        ))}
        {onReview && (
          <button type="button" onClick={() => onReview(null)}>
            <Icon name="chat" size={13} /> Review my trading
          </button>
        )}
      </div>
      <ul>
        {trades.map((trade) => (
          <TradeCard key={trade.id} trade={trade} {...(onReview ? { onReview } : {})} />
        ))}
      </ul>
    </div>
  )
}
