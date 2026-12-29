import { useState, useSyncExternalStore, type ReactElement } from 'react'
import { formatSignedPrice } from '../lib/format'
import type { Practice } from '../trading/practice'
import { summarise, unrealized } from '../trading/engine'
import './PracticeBar.css'

/** Buy and sell with paper money on the bars being replayed. */
export function PracticeBar({
  practice,
  cursor,
  onReview,
}: {
  practice: Practice
  cursor: number
  /** Absent while no model can answer. */
  onReview?: () => void
}): ReactElement {
  const { desk, symbol } = practice
  const account = useSyncExternalStore(desk.store.subscribe, desk.store.get)
  const prices = useSyncExternalStore(desk.priceStore.subscribe, desk.priceStore.get)
  const [qty, setQty] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const price = prices[symbol]
  const position = account.positions.find((candidate) => candidate.symbol === symbol)
  // About a tenth of the account, until they choose.
  const [suggested] = useState(() => (price ? String(Number((account.balance / 10 / price).toPrecision(2))) : '1'))
  const { realized } = summarise(account, prices)
  const open = position && price !== undefined ? unrealized(position, price) : 0
  const live = practice.canTrade(cursor)

  function trade(side: 'buy' | 'sell') {
    const note = reason.trim()
    const refused = desk.submitOrder({ symbol, side, type: 'market', qty: Number(qty ?? suggested), ...(note ? { note } : {}) })
    if (!refused) setReason('')
    setError(refused)
  }

  return (
    // The chart reads letters and arrows as shortcuts.
    <div className="practice-bar" role="group" aria-label="Practice trading" onKeyDown={(event) => event.stopPropagation()}>
      <button type="button" className="practice-sell" disabled={!live} onClick={() => trade('sell')}>
        Sell
      </button>
      <input
        type="number"
        step="any"
        min="0"
        inputMode="decimal"
        aria-label="Practice quantity"
        value={qty ?? suggested}
        onChange={(event) => setQty(event.target.value)}
      />
      <button type="button" className="practice-buy" disabled={!live} onClick={() => trade('buy')}>
        Buy
      </button>
      <input
        type="text"
        className="practice-reason"
        maxLength={500}
        placeholder="Why? (journal)"
        aria-label="Why this trade"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
      />
      {position && (
        <button type="button" disabled={!live} onClick={() => setError(desk.close(symbol))}>
          Close
        </button>
      )}
      <span className="practice-result" title="Open and realised profit of this practice">
        <b className={realized + open > 0 ? 'is-up' : realized + open < 0 ? 'is-down' : ''}>
          {formatSignedPrice(realized + open)}
        </b>
      </span>
      {onReview && account.fills.length > 0 && (
        <button type="button" onClick={onReview}>
          Coach me
        </button>
      )}
      {(error ?? (!live && 'Step forward to the newest bar to trade')) && (
        <p role="status">{error ?? 'Step forward to the newest bar to trade'}</p>
      )}
    </div>
  )
}
