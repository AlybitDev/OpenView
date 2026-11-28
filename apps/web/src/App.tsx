import { INTERVALS, type Interval } from '@openview/shared'
import { useMemo, useState, type FormEvent } from 'react'
import type { Viewport } from './chart/types'
import { visibleRange } from './chart/scales'
import { tailViewport } from './chart/viewport'
import { CandlestickChart, type HoverInfo } from './components/CandlestickChart'
import { DrawingLayer, type Tool } from './components/DrawingLayer'
import { browserDrawingStore } from './data/drawingStore'
import { useCandles } from './hooks/useCandles'
import { formatCompact, formatPercent, formatPrice } from './lib/format'
import './App.css'

const DEFAULT_SYMBOL = 'BTCUSDT'
const DEFAULT_BARS = 200

const TOOLS: readonly { id: Tool; label: string; title: string }[] = [
  { id: 'cursor', label: 'Cursor', title: 'Pan, zoom and crosshair' },
  { id: 'trendline', label: 'Trend line', title: 'Drag between two points' },
  { id: 'horizontal', label: 'Horizontal', title: 'Click to mark a price level' },
]

export default function App() {
  const [symbol, setSymbol] = useState(DEFAULT_SYMBOL)
  const [draft, setDraft] = useState(DEFAULT_SYMBOL)
  const [timeframe, setTimeframe] = useState<Interval>('15m')
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [tool, setTool] = useState<Tool>('cursor')
  const [clearToken, setClearToken] = useState(0)
  const [viewportState, setViewportState] = useState<{ key: string; range: Viewport | null }>({
    key: '',
    range: null,
  })

  const { candles, loading, error, reload } = useCandles({ symbol, interval: timeframe, limit: 500 })

  const seriesKey = `${symbol}|${timeframe}`
  const storedRange = viewportState.key === seriesKey ? viewportState.range : null
  const range = visibleRange(candles.length, storedRange ?? tailViewport(candles.length, DEFAULT_BARS))

  const store = useMemo(() => browserDrawingStore(), [])

  const first = candles.at(0)
  const last = candles.at(-1)
  // A hovered candle belongs to the series that produced it: a new response
  // hands us new objects, so the stale one no longer matches its index.
  const hoveredCandle = hover && candles[hover.index] === hover.candle ? hover.candle : undefined
  const active = hoveredCandle ?? last
  const isUp = active ? active.close >= active.open : true
  const barChange = active ? ((active.close - active.open) / active.open) * 100 : 0
  const seriesChange = first && last ? ((last.close - first.close) / first.close) * 100 : 0

  function handleSymbolSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = draft.trim().toUpperCase()
    if (next && next !== symbol) {
      setSymbol(next)
      setTool('cursor')
    }
  }

  function handleTimeframe(next: Interval) {
    setTimeframe(next)
    setTool('cursor')
  }

  function handleClearDrawings() {
    store.clear(seriesKey)
    setClearToken((value) => value + 1)
  }

  return (
    <div className="app">
      <header className="toolbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">OpenView</span>
        </div>

        <form className="symbol-form" onSubmit={handleSymbolSubmit}>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            aria-label="Symbol"
            spellCheck={false}
            autoComplete="off"
            maxLength={20}
          />
        </form>

        <div className="button-group" role="group" aria-label="Timeframe">
          {INTERVALS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === timeframe}
              onClick={() => handleTimeframe(option)}
            >
              {option}
            </button>
          ))}
        </div>

        <div className="button-group" role="group" aria-label="Drawing tools">
          {TOOLS.map((option) => (
            <button
              key={option.id}
              type="button"
              title={option.title}
              aria-pressed={option.id === tool}
              onClick={() => setTool(option.id)}
            >
              {option.label}
            </button>
          ))}
          <button type="button" className="clear-drawings" onClick={handleClearDrawings}>
            Clear
          </button>
        </div>

        {active && (
          <>
            <div className="quote">
              <span className={`quote-price ${isUp ? 'is-up' : 'is-down'}`}>
                {formatPrice(active.close)}
              </span>
              <span className={`quote-change ${isUp ? 'is-up' : 'is-down'}`}>
                {formatPercent(barChange)}
              </span>
            </div>

            <dl className="stats">
              <div>
                <dt>O</dt>
                <dd>{formatPrice(active.open)}</dd>
              </div>
              <div>
                <dt>H</dt>
                <dd>{formatPrice(active.high)}</dd>
              </div>
              <div>
                <dt>L</dt>
                <dd>{formatPrice(active.low)}</dd>
              </div>
              <div>
                <dt>C</dt>
                <dd>{formatPrice(active.close)}</dd>
              </div>
              <div>
                <dt>V</dt>
                <dd>{formatCompact(active.volume)}</dd>
              </div>
            </dl>

            <div className="period">
              <span className={seriesChange >= 0 ? 'is-up' : 'is-down'}>
                {formatPercent(seriesChange)}
              </span>{' '}
              over {candles.length} bars
            </div>
          </>
        )}
      </header>

      <main className="chart-area">
        <CandlestickChart
          key={seriesKey}
          candles={candles}
          range={range}
          onRangeChange={(next) => setViewportState({ key: seriesKey, range: next })}
          onHoverChange={setHover}
        />

        {candles.length > 0 && (
          <DrawingLayer
            key={seriesKey}
            clearToken={clearToken}
            candles={candles}
            range={range}
            tool={tool}
            seriesKey={seriesKey}
            onToolDone={() => setTool('cursor')}
          />
        )}

        {!loading && error && (
          <div className="chart-message" role="alert">
            <p className="chart-message-title">
              {symbol} · {timeframe}
            </p>
            <p>{error}</p>
            <button type="button" onClick={reload}>
              Retry
            </button>
          </div>
        )}

        {loading && candles.length === 0 && (
          <p className="chart-message chart-message-title">
            Loading {symbol} · {timeframe}…
          </p>
        )}

        {!loading && !error && candles.length === 0 && (
          <p className="chart-message chart-message-title">
            No candles for {symbol} · {timeframe}
          </p>
        )}

        <p className="watermark">OpenView · Binance · drag to pan · scroll to zoom</p>
      </main>
    </div>
  )
}
