import { INTERVALS, type Interval } from '@openview/shared'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ema, lastValue, sma } from './chart/indicators'
import type { OverlaySeries } from './chart/render'
import { visibleRange } from './chart/scales'
import type { Viewport } from './chart/types'
import { tailViewport, zoomViewport } from './chart/viewport'
import { sendDrawingCommand } from './commands'
import { CandlestickChart, type HoverInfo } from './components/CandlestickChart'
import { DrawingLayer, type Tool } from './components/DrawingLayer'
import { RightRail } from './components/RightRail'
import { ToolRail } from './components/ToolRail'
import { useCandles } from './hooks/useCandles'
import { isEditableTarget } from './lib/dom'
import { formatCompact, formatPercent, formatPrice } from './lib/format'
import { toolForShortcut } from './toolbox'
import './App.css'

const DEFAULT_SYMBOL = 'BTCUSDT'
const DEFAULT_BARS = 200

export default function App() {
  const [symbol, setSymbol] = useState(DEFAULT_SYMBOL)
  const [draft, setDraft] = useState(DEFAULT_SYMBOL)
  const [timeframe, setTimeframe] = useState<Interval>('15m')
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [tool, setTool] = useState<Tool>('cursor')
  const [indicators, setIndicators] = useState({ sma: false, ema: false })
  const [magnet, setMagnet] = useState(false)
  const [locked, setLocked] = useState(false)
  const [drawingsHidden, setDrawingsHidden] = useState(false)
  const [viewportState, setViewportState] = useState<{ key: string; range: Viewport | null }>({
    key: '',
    range: null,
  })

  const { candles, loading, error, reload } = useCandles({
    symbol,
    interval: timeframe,
    limit: 500,
  })

  const seriesKey = `${symbol}|${timeframe}`
  const storedRange = viewportState.key === seriesKey ? viewportState.range : null
  const range = visibleRange(candles.length, storedRange ?? tailViewport(candles.length, DEFAULT_BARS))

  const overlays = useMemo<OverlaySeries[]>(() => {
    if (candles.length === 0) return []

    const closes = candles.map((candle) => candle.close)
    const list: OverlaySeries[] = []
    if (indicators.sma) {
      list.push({ id: 'sma20', label: 'SMA 20', color: '#58a6ff', values: sma(closes, 20) })
    }
    if (indicators.ema) {
      list.push({ id: 'ema50', label: 'EMA 50', color: '#f0b90b', values: ema(closes, 50) })
    }
    return list
  }, [candles, indicators])

  const first = candles.at(0)
  const last = candles.at(-1)
  // A hovered candle belongs to the series that produced it: a new response
  // hands us new objects, so the stale one no longer matches its index.
  const hoveredCandle = hover && candles[hover.index] === hover.candle ? hover.candle : undefined
  const active = hoveredCandle ?? last
  const isUp = active ? active.close >= active.open : true
  const barChange = active ? ((active.close - active.open) / active.open) * 100 : 0
  const seriesChange = first && last ? ((last.close - first.close) / first.close) * 100 : 0

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isEditableTarget(event.target)) return
      const next = toolForShortcut(event)
      if (!next) return
      event.preventDefault()
      setTool(next)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  function handleSymbolSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = draft.trim().toUpperCase()
    if (next && next !== symbol) {
      setSymbol(next)
      setTool('cursor')
      setViewportState({ key: `${next}|${timeframe}`, range: null })
    }
  }

  function handleTimeframe(next: Interval) {
    setTimeframe(next)
    setTool('cursor')
    setViewportState({ key: `${symbol}|${next}`, range: null })
  }

  function zoomBy(factor: number) {
    // A zero-length viewport cannot be zoomed back out; ignore clicks while the
    // first request is still in flight.
    if (candles.length === 0) return
    const anchor = (range.from + range.to) / 2
    setViewportState({ key: seriesKey, range: zoomViewport(range, factor, anchor, candles.length) })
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

        <div className="button-group" role="group" aria-label="Indicators">
          <button
            type="button"
            title="Simple moving average, 20 periods"
            aria-pressed={indicators.sma}
            onClick={() => setIndicators((current) => ({ ...current, sma: !current.sma }))}
          >
            SMA 20
          </button>
          <button
            type="button"
            title="Exponential moving average, 50 periods"
            aria-pressed={indicators.ema}
            onClick={() => setIndicators((current) => ({ ...current, ema: !current.ema }))}
          >
            EMA 50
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

      <div className="workspace">
        <ToolRail
          tool={tool}
          magnet={magnet}
          locked={locked}
          hidden={drawingsHidden}
          onTool={setTool}
          onToggleMagnet={() => setMagnet((current) => !current)}
          onToggleLock={() => setLocked((current) => !current)}
          onToggleHidden={() => setDrawingsHidden((current) => !current)}
          onZoom={zoomBy}
          onClearAll={() => sendDrawingCommand('clearAll')}
        />

        <main className="chart-area">
          <CandlestickChart
            key={seriesKey}
            candles={candles}
            range={range}
            overlays={overlays}
            onRangeChange={(next) => setViewportState({ key: seriesKey, range: next })}
            onHoverChange={setHover}
          />

          {candles.length > 0 && (
            <DrawingLayer
              key={seriesKey}
              candles={candles}
              range={range}
              tool={tool}
              seriesKey={seriesKey}
              magnet={magnet}
              hidden={drawingsHidden}
              locked={locked}
              onToolDone={() => setTool('cursor')}
            />
          )}

          {overlays.length > 0 && (
            <ul className="indicator-legend">
              {overlays.map((overlay) => {
                const value = lastValue(overlay.values)
                return (
                  <li key={overlay.id} style={{ color: overlay.color }}>
                    {overlay.label}
                    {value === null ? '' : ` ${formatPrice(value)}`}
                  </li>
                )
              })}
            </ul>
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

        <RightRail />
      </div>
    </div>
  )
}
