import type { Candle, Interval } from '@openview/shared'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_LAYOUT_SYNC,
  layoutForCount,
  type LayoutCount,
  type LayoutSync,
  type LayoutSyncKey,
} from './chart/layouts'
import type { RangePreset } from './chart/ranges'
import type { Viewport } from './chart/types'
import { zoomViewport } from './chart/viewport'
import { sendDrawingCommand } from './commands'
import { AlertsPanel } from './components/AlertsPanel'
import { ChartFooter } from './components/ChartFooter'
import { ChartPane, type PaneSnapshot, type RangeCommand } from './components/ChartPane'
import { ObjectTreePanel } from './components/ObjectTreePanel'
import { PanelResizer } from './components/PanelResizer'
import { RightRail } from './components/RightRail'
import { ToolRail } from './components/ToolRail'
import { TopBar, type IndicatorId } from './components/TopBar'
import { WatchlistPanel } from './components/WatchlistPanel'
import type { Tool } from './components/DrawingLayer'
import { browserAlertStore } from './data/alertStore'
import { checkAlerts, type AlertCondition, type AlertEvent, type PriceAlert } from './data/alerts'
import { browserLayoutStorage, loadLayoutSettings, saveLayoutSettings } from './data/layoutSettings'
import { MAX_PANEL_WIDTH, MIN_PANEL_WIDTH } from './data/panelWidth'
import type { Quote } from './data/quotes'
import { browserWatchlistStore, normaliseSymbol } from './data/watchlistStore'
import { usePanelWidth } from './hooks/usePanelWidth'
import { useWatchlistQuotes } from './hooks/useWatchlistQuotes'
import { isEditableTarget } from './lib/dom'
import type { SidePanelId } from './sidePanels'
import { toolForShortcut } from './toolbox'
import './App.css'

const DEFAULT_SYMBOL = 'BTCUSDT'
const DEFAULT_INTERVAL: Interval = '15m'

interface PaneConfig {
  id: string
  symbol: string
  interval: Interval
}

const INITIAL_PANE: PaneConfig = { id: 'pane-1', symbol: DEFAULT_SYMBOL, interval: DEFAULT_INTERVAL }

function makePanes(count: number): PaneConfig[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `pane-${index + 1}`,
    symbol: DEFAULT_SYMBOL,
    interval: DEFAULT_INTERVAL,
  }))
}

export default function App() {
  const layoutStorage = useMemo(() => browserLayoutStorage(), [])
  const initialLayout = useMemo(
    () => (layoutStorage ? loadLayoutSettings(layoutStorage) : { count: 1 as const, sync: DEFAULT_LAYOUT_SYNC }),
    [layoutStorage],
  )
  const [panes, setPanes] = useState<PaneConfig[]>(() => makePanes(initialLayout.count))
  const [activeIndex, setActiveIndex] = useState(0)
  const [layoutSync, setLayoutSync] = useState<LayoutSync>(initialLayout.sync)
  const [snapshots, setSnapshots] = useState<Record<string, PaneSnapshot>>({})
  const [rangeCommand, setRangeCommand] = useState<RangeCommand | null>(null)
  const rangeNonce = useRef(0)

  const [tool, setTool] = useState<Tool>('cursor')
  const [indicators, setIndicators] = useState<Record<IndicatorId, boolean>>({
    sma: false,
    ema: false,
  })
  const [magnet, setMagnet] = useState(false)
  const [locked, setLocked] = useState(false)
  const [drawingsHidden, setDrawingsHidden] = useState(false)
  const [panel, setPanel] = useState<SidePanelId | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const activePane = panes[activeIndex] ?? INITIAL_PANE
  const symbol = activePane.symbol
  const timeframe = activePane.interval
  const activeSnapshot = snapshots[activePane.id]

  const watchlistStore = useMemo(() => browserWatchlistStore(), [])
  const [watchlist, setWatchlist] = useState<string[]>(() => watchlistStore.load())

  const { width: panelWidth, startResize, resizeBy, resizeTo } = usePanelWidth()

  const alertStore = useMemo(() => browserAlertStore(), [])
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => alertStore.load().alerts)
  const [alertEvents, setAlertEvents] = useState<AlertEvent[]>(() => alertStore.load().events)
  const previousPrices = useRef<Record<string, number>>({})
  const quoteRefs = useRef<Record<string, Quote>>({})
  const lastPriceRef = useRef<Candle | null>(null)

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

  const lastPrice = activeSnapshot?.lastCandle
  const stream = activeSnapshot?.stream ?? 'connecting'

  useEffect(() => {
    watchlistStore.save(watchlist)
  }, [watchlist, watchlistStore])

  useEffect(() => {
    if (!layoutStorage) return
    saveLayoutSettings(layoutStorage, {
      count: panes.length as LayoutCount,
      sync: layoutSync,
    })
  }, [panes.length, layoutSync, layoutStorage])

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
      if (stream === 'live' && lastPrice && quote.symbol === symbol) continue
      fresh[quote.symbol] = quote.price
    }

    if (lastPrice && lastPrice !== lastPriceRef.current) {
      lastPriceRef.current = lastPrice
      fresh[symbol] = lastPrice.close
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
    setAlertEvents(
      (current) =>
        [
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
        ].slice(0, 100),
    )
  }, [alerts, quotes, lastPrice, symbol, stream])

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

  const handleSnapshot = useCallback((paneId: string, next: PaneSnapshot) => {
    setSnapshots((current) => {
      const previous = current[paneId]
      if (previous && sameSnapshot(previous, next)) return current
      return { ...current, [paneId]: next }
    })
  }, [])

  const handleActivate = useCallback(
    (paneId: string) => {
      const index = panes.findIndex((pane) => pane.id === paneId)
      if (index >= 0) setActiveIndex(index)
    },
    [panes],
  )

  function updateActivePane(patch: Partial<Pick<PaneConfig, 'symbol' | 'interval'>>, sync: boolean) {
    const changed = new Set<string>()
    const next = panes.map((pane, index) => {
      if (index !== activeIndex && !sync) return pane
      changed.add(pane.id)
      return { ...pane, ...patch }
    })
    if (changed.size === 0) return

    setPanes(next)
    setSnapshots((current) => {
      const kept = { ...current }
      for (const id of changed) delete kept[id]
      return kept
    })
  }

  function handleSymbol(next: string) {
    if (next === symbol) return
    setTool('cursor')
    setRangeCommand(null)
    updateActivePane({ symbol: next }, layoutSync.symbol)
  }

  function handleTimeframe(next: Interval) {
    if (next === timeframe) return
    setTool('cursor')
    setRangeCommand(null)
    updateActivePane({ interval: next }, layoutSync.interval)
  }

  function handleLayout(count: LayoutCount) {
    const next = panes.slice(0, count)
    const base = panes[activeIndex] ?? panes[0] ?? INITIAL_PANE
    while (next.length < count) {
      next.push({
        id: `pane-${next.length + 1}`,
        symbol: base.symbol,
        interval: base.interval,
      })
    }

    setPanes(next)
    setActiveIndex((current) => Math.min(current, count - 1))
    setRangeCommand(null)
    setSnapshots((current) => {
      const ids = new Set(next.map((pane) => pane.id))
      const kept: Record<string, PaneSnapshot> = {}
      for (const [id, snapshot] of Object.entries(current)) {
        if (ids.has(id)) kept[id] = snapshot
      }
      return kept
    })
  }

  function toggleSync(key: LayoutSyncKey) {
    setLayoutSync((current) => ({ ...current, [key]: !current[key] }))
  }

  function handleRange(range: Viewport, preset: RangePreset) {
    rangeNonce.current += 1
    setRangeCommand({ range, preset, nonce: rangeNonce.current })
  }

  function handleZoom(factor: number) {
    const snapshot = activeSnapshot
    if (!snapshot || snapshot.candles.length === 0) return
    const anchor = (snapshot.range.from + snapshot.range.to) / 2
    rangeNonce.current += 1
    setRangeCommand({
      range: zoomViewport(snapshot.range, factor, anchor, snapshot.candles.length),
      preset: null,
      nonce: rangeNonce.current,
    })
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

  const layout = layoutForCount(panes.length as LayoutCount)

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
        layout={panes.length as LayoutCount}
        sync={layoutSync}
        onLayout={handleLayout}
        onSync={toggleSync}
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
          onZoom={handleZoom}
          onClearAll={() => sendDrawingCommand({ type: 'clearAll' })}
        />

        <div className="chart-column">
          <div
            className="chart-grid"
            style={{
              gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
            }}
          >
            {panes.map((pane, index) => (
              <ChartPane
                key={`${pane.id}|${pane.symbol}|${pane.interval}`}
                paneId={pane.id}
                symbol={pane.symbol}
                interval={pane.interval}
                active={index === activeIndex}
                compact={panes.length > 1}
                now={now}
                tool={tool}
                magnet={magnet}
                hidden={drawingsHidden}
                locked={locked}
                indicators={indicators}
                rangeCommand={index === activeIndex ? rangeCommand : null}
                onActivate={handleActivate}
                onSnapshot={handleSnapshot}
                onToolDone={() => setTool('cursor')}
                span={panes.length === 3 && index === 0 ? 2 : undefined}
              />
            ))}
          </div>

          {panes.length === 1 && activeSnapshot && (
            <ChartFooter
              candles={activeSnapshot.candles}
              preset={activeSnapshot.preset}
              now={now}
              onRange={handleRange}
            />
          )}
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
            overlays={activeSnapshot?.overlays ?? []}
            drawings={activeSnapshot?.drawings ?? []}
            candle={activeSnapshot?.candle}
            index={activeSnapshot?.index ?? -1}
            canEditDrawings={(activeSnapshot?.candles.length ?? 0) > 0}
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
            currentPrice={lastPrice?.close ?? null}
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

function sameSnapshot(a: PaneSnapshot, b: PaneSnapshot): boolean {
  return (
    a.candles === b.candles &&
    a.candle === b.candle &&
    a.index === b.index &&
    a.range.from === b.range.from &&
    a.range.to === b.range.to &&
    a.preset === b.preset &&
    a.drawings === b.drawings &&
    a.overlays === b.overlays &&
    a.lastCandle === b.lastCandle &&
    a.stream === b.stream
  )
}
