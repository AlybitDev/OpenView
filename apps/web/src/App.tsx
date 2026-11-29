import type { Candle, Interval } from '@openview/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ema, sma } from './chart/indicators'
import { rangeForPreset, type RangePreset } from './chart/ranges'
import type { OverlaySeries } from './chart/render'
import { visibleRange } from './chart/scales'
import type { Viewport } from './chart/types'
import { tailViewport, zoomViewport } from './chart/viewport'
import { sendDrawingCommand } from './commands'
import { AlertsPanel } from './components/AlertsPanel'
import { ChartFooter } from './components/ChartFooter'
import { ChartLegend } from './components/ChartLegend'
import { CandlestickChart, type HoverInfo } from './components/CandlestickChart'
import { DrawingLayer, type Tool } from './components/DrawingLayer'
import { ObjectTreePanel } from './components/ObjectTreePanel'
import { PanelResizer } from './components/PanelResizer'
import { RightRail } from './components/RightRail'
import { WatchlistPanel } from './components/WatchlistPanel'
import { ToolRail } from './components/ToolRail'
import { TopBar, type IndicatorId } from './components/TopBar'
import type { Drawing } from './chart/drawings'
import { browserAlertStore } from './data/alertStore'
import { checkAlerts, type AlertCondition, type AlertEvent, type PriceAlert } from './data/alerts'
import type { Quote } from './data/quotes'
import { browserWatchlistStore, normaliseSymbol } from './data/watchlistStore'
import { useCandles } from './hooks/useCandles'
import { MAX_PANEL_WIDTH, MIN_PANEL_WIDTH } from './data/panelWidth'
import { usePanelWidth } from './hooks/usePanelWidth'
import { useWatchlistQuotes } from './hooks/useWatchlistQuotes'
import { isEditableTarget } from './lib/dom'
import { formatCountdown } from './lib/format'
import type { SidePanelId } from './sidePanels'
import { toolForShortcut } from './toolbox'
import './App.css'

const DEFAULT_SYMBOL = 'BTCUSDT'
const DEFAULT_BARS = 200

const INTERVAL_MS: Record<Interval, number> = {
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
}

export default function App() {
  const [symbol, setSymbol] = useState(DEFAULT_SYMBOL)
  const [timeframe, setTimeframe] = useState<Interval>('15m')
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [tool, setTool] = useState<Tool>('cursor')
  const [indicators, setIndicators] = useState<Record<IndicatorId, boolean>>({
    sma: false,
    ema: false,
  })
  const [magnet, setMagnet] = useState(false)
  const [locked, setLocked] = useState(false)
  const [drawingsHidden, setDrawingsHidden] = useState(false)
  const [panel, setPanel] = useState<SidePanelId | null>(null)
  const [preset, setPreset] = useState<RangePreset | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [viewportState, setViewportState] = useState<{ key: string; range: Viewport | null }>({
    key: '',
    range: null,
  })

  const { candles, loading, error, stream, reload } = useCandles({
    symbol,
    interval: timeframe,
    limit: 500,
  })

  const watchlistStore = useMemo(() => browserWatchlistStore(), [])
  const [watchlist, setWatchlist] = useState<string[]>(() => watchlistStore.load())

  const { width: panelWidth, startResize, resizeBy, resizeTo } = usePanelWidth()

  const alertStore = useMemo(() => browserAlertStore(), [])
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => alertStore.load().alerts)
  const [alertEvents, setAlertEvents] = useState<AlertEvent[]>(() => alertStore.load().events)
  const previousPrices = useRef<Record<string, number>>({})
  const quoteRefs = useRef<Record<string, Quote>>({})
  const lastPriceRef = useRef<Candle | null>(null)
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const handleDrawingsChange = useCallback((next: Drawing[]) => setDrawings(next), [])

  // Alert symbols outside the watchlist still need a price feed; fold them into
  // the same quote poll.
  const quoteSymbols = useMemo(() => {
    const next = new Set(watchlist)
    for (const alert of alerts) {
      if (alert.status === 'active') next.add(alert.symbol)
    }
    return [...next]
  }, [watchlist, alerts])
  const { quotes, loading: quotesLoading } = useWatchlistQuotes(quoteSymbols)

  const seriesKey = `${symbol}|${timeframe}`
  const storedRange = viewportState.key === seriesKey ? viewportState.range : null
  // A preset is a live window, not a frozen one: recomputing it from the newest
  // candle keeps "1D" on the last 24 hours as bars stream in.
  const presetRange = preset ? rangeForPreset(candles, preset) : null
  const range = visibleRange(
    candles.length,
    presetRange ?? storedRange ?? tailViewport(candles.length, DEFAULT_BARS),
  )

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

  const last = candles.at(-1)
  // A hovered candle belongs to the series that produced it: a new response
  // hands us new objects, so the stale one no longer matches its index.
  const hoveredCandle = hover && candles[hover.index] === hover.candle ? hover.candle : undefined
  const active = hoveredCandle ?? last
  const activeIndex = hoveredCandle && hover ? hover.index : candles.length - 1
  const countdown = last ? formatCountdown(last.time + INTERVAL_MS[timeframe] - now) : undefined

  useEffect(() => {
    watchlistStore.save(watchlist)
  }, [watchlist, watchlistStore])

  useEffect(() => {
    alertStore.save({ alerts, events: alertEvents })
  }, [alerts, alertEvents, alertStore])

  // Alerts are checked on fresh observations only: a newly polled quote or a
  // new live candle. A cached quote must not count as a new price when the
  // chart switches symbol, or an old crossing could fire.
  useEffect(() => {
    const fresh: Record<string, number> = {}

    for (const quote of Object.values(quotes)) {
      if (quoteRefs.current[quote.symbol] === quote) continue
      quoteRefs.current[quote.symbol] = quote
      // While the live feed is healthy it is the newest sample for its symbol;
      // a later daily quote must not rewind it. When the stream is down, fall
      // back to quotes so alerts on that symbol still work.
      if (stream === 'live' && last && quote.symbol === symbol) continue
      fresh[quote.symbol] = quote.price
    }

    if (last && last !== lastPriceRef.current) {
      lastPriceRef.current = last
      fresh[symbol] = last.close
    }

    if (Object.keys(fresh).length === 0) return

    const fired = checkAlerts(alerts, fresh, previousPrices.current, Date.now())
    previousPrices.current = { ...previousPrices.current, ...fresh }
    if (fired.length === 0) return

    const byId = new Map(fired.map((trigger) => [trigger.alertId, trigger]))
    setAlerts((current) =>
      current.map((alert) => {
        const trigger = byId.get(alert.id)
        return trigger ? { ...alert, status: 'triggered', triggeredAt: trigger.time } : alert
      }),
    )
    setAlertEvents((current) => [
      ...fired.flatMap((trigger) => {
        const alert = alerts.find((candidate) => candidate.id === trigger.alertId)
        if (!alert) return []
        return [
          {
            id: crypto.randomUUID(),
            alertId: alert.id,
            symbol: alert.symbol,
            condition: alert.condition,
            target: alert.price,
            price: trigger.price,
            time: trigger.time,
          },
        ]
      }),
      ...current,
    ].slice(0, 100))
  }, [alerts, quotes, last, symbol, stream])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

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

  function resetView() {
    setPreset(null)
    setViewportState({ key: seriesKey, range: null })
  }

  function handleSymbol(next: string) {
    if (next !== symbol) setDrawings([])
    setSymbol(next)
    setTool('cursor')
    resetView()
  }

  function handleTimeframe(next: Interval) {
    if (next !== timeframe) setDrawings([])
    setTimeframe(next)
    setTool('cursor')
    resetView()
  }

  function handleRange(_next: Viewport, nextPreset: RangePreset) {
    // The range itself is derived from the preset, so it keeps following new
    // candles. Drop any manual viewport so leaving the preset is predictable.
    setViewportState({ key: seriesKey, range: null })
    setPreset(nextPreset)
  }

  function zoomBy(factor: number) {
    // A zero-length viewport cannot be zoomed back out; ignore clicks while the
    // first request is still in flight.
    if (candles.length === 0) return
    const anchor = (range.from + range.to) / 2
    setViewportState({ key: seriesKey, range: zoomViewport(range, factor, anchor, candles.length) })
    setPreset(null)
  }

  function addToWatchlist(raw: string) {
    const next = normaliseSymbol(raw)
    if (!next) return
    setWatchlist((current) => (current.includes(next) ? current : [...current, next]))
  }

  function removeFromWatchlist(toRemove: string) {
    setWatchlist((current) => current.filter((entry) => entry !== toRemove))
  }

  function createAlert(input: { symbol: string; condition: AlertCondition; price: number }) {
    const alert: PriceAlert = {
      id: crypto.randomUUID(),
      symbol: input.symbol,
      condition: input.condition,
      price: input.price,
      createdAt: Date.now(),
      status: 'active',
    }
    setAlerts((current) => [alert, ...current])
  }

  function removeAlert(id: string) {
    setAlerts((current) => current.filter((alert) => alert.id !== id))
  }

  function toggleIndicator(id: IndicatorId) {
    setIndicators((current) => ({ ...current, [id]: !current[id] }))
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
      return
    }
    void document.documentElement.requestFullscreen().catch(() => undefined)
  }

  return (
    <div className="app">
      <TopBar
        symbol={symbol}
        interval={timeframe}
        indicators={indicators}
        drawingsHidden={drawingsHidden}
        onSymbol={handleSymbol}
        onInterval={handleTimeframe}
        onToggleIndicator={toggleIndicator}
        onUndo={() => sendDrawingCommand({ type: 'undo' })}
        onRedo={() => sendDrawingCommand({ type: 'redo' })}
        onFullscreen={toggleFullscreen}
        onToggleDrawings={() => setDrawingsHidden((current) => !current)}
        onAlerts={() => setPanel('alerts')}
      />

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
          onClearAll={() => sendDrawingCommand({ type: 'clearAll' })}
        />

        <div className="chart-column">
          <main className="chart-area">
            <CandlestickChart
              key={seriesKey}
              candles={candles}
              range={range}
              overlays={overlays}
              countdown={countdown}
              onRangeChange={(next) => {
                setViewportState({ key: seriesKey, range: next })
                setPreset(null)
              }}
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
                onDrawingsChange={handleDrawingsChange}
                onToolDone={() => setTool('cursor')}
              />
            )}

            {candles.length > 0 && (
              <ChartLegend
                symbol={symbol}
                interval={timeframe}
                candle={active}
                index={activeIndex}
                status={stream}
                overlays={overlays}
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

            <div className="chart-watermark" aria-hidden="true">
              <span className="brand-mark" />
              <span>OpenView</span>
            </div>
          </main>

          <ChartFooter candles={candles} preset={preset} now={now} onRange={handleRange} />
        </div>

        {panel !== null && (
          <PanelResizer
            width={panelWidth}
            min={MIN_PANEL_WIDTH}
            max={MAX_PANEL_WIDTH}
            onPointerDown={startResize}
            onResizeBy={resizeBy}
            onResizeTo={resizeTo}
          />
        )}

        {panel === 'watchlist' && (
          <WatchlistPanel
            width={panelWidth}
            symbols={watchlist}
            quotes={quotes}
            loading={quotesLoading}
            selected={symbol}
            onSelect={handleSymbol}
            onAdd={addToWatchlist}
            onRemove={removeFromWatchlist}
          />
        )}

        {panel === 'objects' && (
          <ObjectTreePanel
            width={panelWidth}
            symbol={symbol}
            interval={timeframe}
            overlays={overlays}
            drawings={drawings}
            candle={active}
            index={activeIndex}
            canEditDrawings={candles.length > 0}
            onRemoveDrawing={(id) => sendDrawingCommand({ type: 'remove', id })}
            onClearDrawings={() => sendDrawingCommand({ type: 'clearAll' })}
          />
        )}

        {panel === 'alerts' && (
          <AlertsPanel
            width={panelWidth}
            alerts={alerts}
            events={alertEvents}
            defaultSymbol={symbol}
            currentPrice={last?.close ?? null}
            onCreate={createAlert}
            onRemove={removeAlert}
            onSelectSymbol={handleSymbol}
          />
        )}

        <RightRail panel={panel} onPanel={setPanel} />
      </div>
    </div>
  )
}
