import { useState, type FormEvent, type ReactElement } from 'react'
import { describeSymbol } from '../data/symbols'
import { usePaperAccount, usePaperPrices } from '../hooks/usePaperTrading'
import { formatAdaptive, formatPrice } from '../lib/format'
import { submitOrder } from '../trading/account'
import { summarise, type OrderType, type Side } from '../trading/engine'
import { noteReason, takeReason } from '../trading/journalStore'
import { paperStore } from '../trading/store'
import { CoinLogo } from './CoinLogo'
import { Icon } from './Icon'
import './OrderPanel.css'

interface OrderPanelProps {
  symbol: string
  side: Side
  onSide: (side: Side) => void
  width?: number
  onClose: () => void
}

const TYPES: readonly { id: OrderType; label: string }[] = [
  { id: 'market', label: 'Market' },
  { id: 'limit', label: 'Limit' },
  { id: 'stop', label: 'Stop' },
]

/** A starting price near the market, with no more decimals than it needs. */
const near = (price: number, ratio = 1) => String(Number((price * ratio).toPrecision(6)))

/** The order ticket of the paper account. */
export function OrderPanel({ symbol, side, onSide, width, onClose }: OrderPanelProps): ReactElement {
  const account = usePaperAccount()
  const prices = usePaperPrices()
  const market = prices[symbol]
  const { base } = describeSymbol(symbol)

  const [type, setType] = useState<OrderType>('market')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState('1')
  const [takeProfit, setTakeProfit] = useState<string | null>(null)
  const [stopLoss, setStopLoss] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null)

  // The chart's buttons change the side too; brackets for the other side are wrong.
  const [shownSide, setShownSide] = useState(side)
  if (shownSide !== side) {
    setShownSide(side)
    setMessage(null)
    setTakeProfit(null)
    setStopLoss(null)
  }

  const way = side === 'buy' ? 1 : -1
  const entry = type === 'market' ? market : Number(price)
  const value = entry && Number(qty) > 0 ? entry * Number(qty) : 0
  const { available } = summarise(account, prices)
  const verb = side === 'buy' ? 'Buy' : 'Sell'
  const at = type === 'market' ? 'MKT' : `${price || '—'} ${type === 'limit' ? 'LMT' : 'STP'}`

  function choose(next: OrderType) {
    setType(next)
    setMessage(null)
    // A buy limit waits below the market and a buy stop above it.
    if (market && next !== 'market') setPrice(near(market, 1 + way * (next === 'limit' ? -0.005 : 0.005)))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    // Noted first: the journal reads it the moment the order fills.
    const fresh = !account.positions.some((position) => position.symbol === symbol)
    if (fresh) noteReason(`live:${symbol}`, reason)
    const error = submitOrder({
      symbol,
      side,
      type,
      qty: Number(qty),
      ...(type === 'market' ? {} : { price: Number(price) }),
      ...(takeProfit === null ? {} : { takeProfit: Number(takeProfit) }),
      ...(stopLoss === null ? {} : { stopLoss: Number(stopLoss) }),
    })
    if (error) takeReason(`live:${symbol}`)
    else setReason('')
    const lost = paperStore.isSaved() ? '' : ', but this browser did not save it'
    setMessage(error ? { text: error, failed: true } : { text: `${verb} order accepted${lost}`, failed: false })
  }

  function bracket(
    label: string,
    value: string | null,
    set: (next: string | null) => void,
    direction: number,
  ): ReactElement {
    return (
      <div className="order-bracket">
        <label className="order-check">
          <input
            type="checkbox"
            checked={value !== null}
            disabled={!entry}
            onChange={(event) =>
              set(event.target.checked && entry ? near(entry, 1 + direction * way * 0.01) : null)
            }
          />
          <span>{label}</span>
        </label>
        {value !== null && (
          <input
            className="order-input"
            type="number"
            step="any"
            min="0"
            inputMode="decimal"
            aria-label={`${label} price`}
            value={value}
            onChange={(event) => set(event.target.value)}
          />
        )}
      </div>
    )
  }

  return (
    <aside
      className="side-panel order-panel"
      aria-label="Order panel"
      style={width === undefined ? undefined : { flexBasis: width }}
    >
      <div className="panel-head">
        <span className="order-title">
          <CoinLogo symbol={symbol} className="coin-dot" />
          <strong>{symbol}</strong>
          <small>Paper Trading</small>
        </span>
        <button type="button" className="panel-icon panel-close" aria-label="Close order panel" onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </div>

      <form className="order-form" onSubmit={submit} noValidate>
        <div className="order-sides" role="group" aria-label="Side">
          {(['sell', 'buy'] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={`order-side is-${option}`}
              aria-pressed={side === option}
              onClick={() => onSide(option)}
            >
              <span>{option === 'buy' ? 'Buy' : 'Sell'}</span>
              <b>{market ? formatAdaptive(market) : '—'}</b>
            </button>
          ))}
        </div>

        <div className="segmented" role="group" aria-label="Order type">
          {TYPES.map((option) => (
            <button
              key={option.id}
              type="button"
              className={type === option.id ? 'is-active' : ''}
              aria-pressed={type === option.id}
              onClick={() => choose(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>

        {type !== 'market' && (
          <label className="order-field">
            <span>{type === 'limit' ? 'Limit price' : 'Stop price'}</span>
            <input
              className="order-input"
              type="number"
              step="any"
              min="0"
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </label>
        )}

        <label className="order-field">
          <span>Units ({base})</span>
          <input
            className="order-input"
            type="number"
            step="any"
            min="0"
            inputMode="decimal"
            value={qty}
            onChange={(event) => setQty(event.target.value)}
          />
        </label>

        {bracket('Take profit', takeProfit, setTakeProfit, 1)}
        {bracket('Stop loss', stopLoss, setStopLoss, -1)}

        <label className="order-field">
          <span>Why this trade? (journal)</span>
          <input
            className="order-input"
            type="text"
            maxLength={500}
            placeholder="Optional"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>

        <dl className="order-info">
          <dt>Trade value</dt>
          <dd>{formatPrice(value)}</dd>
          <dt>Margin ({account.leverage}×)</dt>
          <dd>{formatPrice(value / account.leverage)}</dd>
          <dt>Available funds</dt>
          <dd>{formatPrice(available)}</dd>
        </dl>

        <button type="submit" className={`order-submit is-${side}`} disabled={!market}>
          {verb} {qty || 0} {base} @ {at}
        </button>
        {message && (
          <p className={message.failed ? 'order-message is-down' : 'order-message is-up'} role="status">
            {message.text}
          </p>
        )}
        <p className="order-note">Simulated money. Orders fill from live prices while OpenView is open.</p>
      </form>
    </aside>
  )
}
