import { useState, type FormEvent } from 'react'
import type { Quote } from '../data/quotes'
import { describeSymbol, symbolAccent } from '../data/symbols'
import { normaliseSymbol } from '../data/watchlistStore'
import { formatAdaptive, formatCompact, formatPercent, formatSignedAdaptive } from '../lib/format'
import { Icon } from './Icon'
import './SidePanel.css'
import './WatchlistPanel.css'

interface WatchlistPanelProps {
  /** Dock width in pixels, driven by the resizer. */
  width?: number
  symbols: readonly string[]
  quotes: Record<string, Quote>
  loading: boolean
  selected: string
  exchangeLabel: string
  onSelect: (symbol: string) => void
  onAdd: (symbol: string) => void
  onRemove: (symbol: string) => void
  onClose: () => void
}

/** Right-hand watchlist: quote table plus the selected pair's detail card. */
export function WatchlistPanel({
  width,
  symbols,
  quotes,
  loading,
  selected,
  exchangeLabel,
  onSelect,
  onAdd,
  onRemove,
  onClose,
}: WatchlistPanelProps) {
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const symbol = normaliseSymbol(draft)
    if (!symbol) {
      setError('Enter a pair such as ETHUSDT')
      return
    }
    if (symbols.includes(symbol)) {
      setError('Already in the watchlist')
      return
    }
    onAdd(symbol)
    setDraft('')
    setError(null)
    setAdding(false)
  }

  return (
    <aside
      className="side-panel"
      aria-label="Watchlist"
      style={width === undefined ? undefined : { flexBasis: width }}
    >
      <header className="panel-head">
        <h2 className="panel-title">
          Watchlist
          <Icon name="chevronDown" size={14} />
        </h2>
        <div className="panel-actions">
          <button
            type="button"
            className="panel-icon"
            title="Add symbol"
            aria-expanded={adding}
            onClick={() => {
              setAdding((current) => !current)
              setError(null)
            }}
          >
            <Icon name="plus" size={18} />
          </button>
          <button type="button" className="panel-icon" aria-disabled="true" title="Expand — not built yet">
            <Icon name="fullscreen" size={16} />
          </button>
          <button type="button" className="panel-icon" aria-disabled="true" title="More — not built yet">
            <Icon name="more" size={18} />
          </button>
          <button
            type="button"
            className="panel-icon panel-close"
            title="Close panel"
            aria-label="Close watchlist"
            onClick={onClose}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      </header>

      {adding && (
        <form className="watchlist-add" onSubmit={submit}>
          <div className="watchlist-add-row">
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="ETHUSDT"
              aria-label="Add symbol to watchlist"
              aria-describedby={error ? 'watchlist-add-error' : undefined}
              aria-invalid={error ? true : undefined}
              spellCheck={false}
              autoComplete="off"
              maxLength={24}
              autoFocus
            />
            <button type="submit">Add</button>
          </div>
          {error && (
            <p className="watchlist-error" id="watchlist-add-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}

      <div className="watchlist-head" aria-hidden="true">
        <span>Symbol</span>
        <span>Last</span>
        <span>Chg</span>
        <span>Chg%</span>
        <span />
      </div>

      <div className="watchlist-rows">
        {symbols.length === 0 && (
          <p className="watchlist-empty">No symbols yet — add one with the plus button.</p>
        )}

        {symbols.map((symbol) => {
          const quote = quotes[symbol]
          const info = describeSymbol(symbol)
          const tone = quote && quote.change < 0 ? 'is-down' : 'is-up'

          return (
            <div
              key={symbol}
              className={`watchlist-row${symbol === selected ? ' is-selected' : ''}`}
            >
              <button
                type="button"
                className="row-select"
                aria-pressed={symbol === selected}
                onClick={() => onSelect(symbol)}
              >
                <span className="symbol-cell">
                  <span
                    className="coin-dot"
                    style={{ background: symbolAccent(symbol) }}
                    aria-hidden="true"
                  >
                    {(info.base || symbol).slice(0, 1)}
                  </span>
                  <span className="row-symbol">{symbol}</span>
                  <span className="row-name">{info.title}</span>
                </span>
                <span className="num">{quote ? formatAdaptive(quote.price) : '—'}</span>
                <span className={`num ${tone}`}>
                  {quote ? formatSignedAdaptive(quote.change) : '—'}
                </span>
                <span className={`num ${tone}`}>
                  {quote ? formatPercent(quote.changePercent) : loading ? '…' : '—'}
                </span>
              </button>
              <button
                type="button"
                className="row-remove"
                title={`Remove ${symbol}`}
                aria-label={`Remove ${symbol} from watchlist`}
                onClick={() => onRemove(symbol)}
              >
                <Icon name="trash" size={14} />
              </button>
            </div>
          )
        })}
      </div>

      <WatchlistDetail
        symbol={selected}
        quote={quotes[selected]}
        exchangeLabel={exchangeLabel}
      />
    </aside>
  )
}

function WatchlistDetail({
  symbol,
  quote,
  exchangeLabel,
}: {
  symbol: string
  quote: Quote | undefined
  exchangeLabel: string
}) {
  const info = describeSymbol(symbol)
  const tone = quote && quote.change < 0 ? 'is-down' : 'is-up'
  const volumeRatio =
    quote && quote.averageVolume > 0 ? Math.min(1, quote.volume / quote.averageVolume) : 0

  return (
    <section className="watchlist-detail" aria-label={`${symbol} details`}>
      <header className="detail-head">
        <span
          className="coin-dot is-large"
          style={{ background: symbolAccent(info.symbol) }}
          aria-hidden="true"
        >
          {(info.base || info.symbol).slice(0, 1)}
        </span>
        <span className="detail-symbol">{symbol}</span>
        <div className="detail-actions">
          <button type="button" className="panel-icon" aria-disabled="true" title="Compare — not built yet">
            <Icon name="layout" size={16} />
          </button>
          <button type="button" className="panel-icon" aria-disabled="true" title="Edit — not built yet">
            <Icon name="pencil" size={16} />
          </button>
          <button type="button" className="panel-icon" aria-disabled="true" title="More — not built yet">
            <Icon name="more" size={18} />
          </button>
        </div>
      </header>

      <p className="detail-name">
        {info.title} <span className="detail-source">{exchangeLabel}</span>
      </p>
      <p className="detail-market">Spot · Crypto</p>

      <div className="detail-price-row">
        <span className={`detail-price ${tone}`}>
          {quote ? formatAdaptive(quote.price) : '—'}
        </span>
        <span className="detail-currency">{info.quote || 'USD'}</span>
        {quote && (
          <span className={`detail-change ${tone}`}>
            {formatSignedAdaptive(quote.change)} {formatPercent(quote.changePercent)}
          </span>
        )}
      </div>

      <p className="market-open">
        <i aria-hidden="true" />
        Market open
      </p>

      {quote && (
        <>
          <div className="volume-line">
            <span>Volume</span>
            <span>{formatCompact(quote.volume)}</span>
          </div>
          <div
            className="volume-bar"
            role="img"
            aria-label={`Volume is ${Math.round(volumeRatio * 100)}% of the 30-day average`}
          >
            <span style={{ width: `${Math.round(volumeRatio * 100)}%` }} />
          </div>
          <p className="volume-caption">
            Avg. volume (30D) <span>{formatCompact(quote.averageVolume)}</span>
          </p>

          <h3 className="detail-heading">Key stats</h3>
          <dl className="detail-stats">
            <div>
              <dt>Day volume</dt>
              <dd>{formatCompact(quote.volume)}</dd>
            </div>
            <div>
              <dt>Day high</dt>
              <dd>{formatAdaptive(quote.high)}</dd>
            </div>
            <div>
              <dt>Day low</dt>
              <dd>{formatAdaptive(quote.low)}</dd>
            </div>
            <div>
              <dt>Previous close</dt>
              <dd>{formatAdaptive(quote.previousClose)}</dd>
            </div>
          </dl>
        </>
      )}
    </section>
  )
}
