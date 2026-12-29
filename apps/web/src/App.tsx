import { randomId } from './lib/id'
import type { Candle, Interval } from '@openview/shared'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  DEFAULT_LAYOUT_SYNC,
  layoutForCount,
  type LayoutCount,
  type LayoutSync,
  type LayoutSyncKey,
} from './chart/layouts'
import { joinSync } from './chart/sync'
import { PRESET_INTERVAL, type RangePreset } from './chart/ranges'
import { isChartType, type ChartType } from './chart/chartTypes'
import type { ChartController, MagnetMode, Tool } from './chart/controller'
import { AccountPanel } from './components/AccountPanel'
import { AlertsPanel } from './components/AlertsPanel'
import { OrderPanel } from './components/OrderPanel'
import { usePaperAccount, usePaperFeed } from './hooks/usePaperTrading'
import { announceFills } from './trading/announce'
import type { Side } from './trading/engine'
import { ChartFooter } from './components/ChartFooter'
import { ChartPane, type PaneSnapshot, type RangeCommand } from './components/ChartPane'
import { IndicatorSettingsDialog } from './components/IndicatorSettingsDialog'
import { MobileDrawingsSheet } from './components/MobileDrawingsSheet'
import { MobileMenu } from './components/MobileMenu'
import { MobileNav } from './components/MobileNav'
import { ObjectTreePanel } from './components/ObjectTreePanel'
import { PanelResizer } from './components/PanelResizer'
import { RightRail } from './components/RightRail'
import { ToolRail } from './components/ToolRail'
import { TopBar } from './components/TopBar'
import { WatchlistPanel } from './components/WatchlistPanel'
import { browserAlertStore } from './data/alertStore'
import {
  checkAlerts,
  type AlertCondition,
  type AlertEvent,
  type AlertTrigger,
  type PriceAlert,
} from './data/alerts'
import { AgentToast } from './components/AgentToast'
import { drawingStore } from './data/drawingStore'
import { withPaneIds, type ReplayAction, type ReplayCommand } from './data/agentWorkspace'
import { AgentPanel } from './components/AgentPanel'
import { useAgentChat } from './hooks/useAgentChat'
import { initialPanel, savePanel } from './data/panelChoice'
import type { Pointed } from './data/pointing'
import type { Trade } from './trading/journal'
import { keepJournal } from './trading/journalKeeper'
import { journalStore } from './trading/journalStore'
import { patchPanes } from './data/agentCommands'
import type { Scan } from './data/scan'
import { scanWatchlist } from './data/scanRunner'
import { dayOf, scanDue, scanStore } from './data/scanStore'
import { paperStore } from './trading/store'
import { createRangeWaiter } from './data/rangeWaiter'
import { useAgentBridge } from './hooks/useAgentBridge'
import { fetchExchange, UNKNOWN_EXCHANGE } from './data/exchange'
import {
  browserIndicatorStorage,
  defaultIndicatorSettings,
  loadIndicatorSettings,
  saveIndicatorSettings,
} from './data/indicatorSettings'
import { browserLayoutStorage, loadLayoutSettings, saveLayoutSettings } from './data/layoutSettings'
import { MAX_PANEL_WIDTH, MIN_PANEL_WIDTH } from './data/panelWidth'
import type { Quote } from './data/quotes'
import {
  browserSavedLayoutStorage,
  loadSavedLayouts,
  removeSavedLayout,
  saveNamedLayout,
  saveSavedLayouts,
  type SavedLayout,
} from './data/savedLayouts'
import { browserWatchlistStore, normaliseSymbol } from './data/watchlistStore'
import { useMediaQuery } from './hooks/useMediaQuery'
import { usePanelWidth } from './hooks/usePanelWidth'
import { useWatchlistQuotes } from './hooks/useWatchlistQuotes'
import { isEditableTarget } from './lib/dom'
import type { SidePanelId } from './sidePanels'
import { toolForShortcut } from './toolbox'
import './App.css'

const CHART_TYPE_KEY = 'openview:chart-type'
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
  // A command dropped here is also dropped by its pane, so it cannot apply later.
  const [rangeWaiter] = useState(createRangeWaiter)
  useEffect(() => rangeWaiter.changed(rangeCommand?.nonce), [rangeWaiter, rangeCommand])
  const replayingRef = useRef(new Set<string>())

  const [tool, setTool] = useState<Tool>('cursor')
  const [chartType, setChartType] = useState<ChartType>(() => {
    try {
      const saved = window.localStorage.getItem(CHART_TYPE_KEY)
      return isChartType(saved) ? saved : 'candles'
    } catch {
      return 'candles'
    }
  })
  /** Per pane: the latest replay request. */
  const [replayCommands, setReplayCommands] = useState<Record<string, ReplayCommand>>({})
  const phone = useMediaQuery('(max-width: 760px)')
  const indicatorStorage = useMemo(() => browserIndicatorStorage(), [])
  const [indicators, setIndicators] = useState(() =>
    indicatorStorage ? loadIndicatorSettings(indicatorStorage) : defaultIndicatorSettings(),
  )
  const [indicatorDialog, setIndicatorDialog] = useState(false)
  const indicatorOpenerRef = useRef<HTMLElement | null>(null)
  const [magnet, setMagnet] = useState<MagnetMode>('off')
  const [keepDrawing, setKeepDrawing] = useState(false)
  const [locked, setLocked] = useState(false)
  const [drawingsHidden, setDrawingsHidden] = useState(false)
  const [panel, setPanel] = useState<SidePanelId | null>(initialPanel)
  useEffect(() => savePanel(panel), [panel])
  const chat = useAgentChat()
  const [picking, setPicking] = useState(false)
  const [pointed, setPointed] = useState<Pointed | null>(null)
  const [toolRailOpen, setToolRailOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [exchange, setExchange] = useState(UNKNOWN_EXCHANGE)
  const savedLayoutStorage = useMemo(() => browserSavedLayoutStorage(), [])
  const [savedLayouts, setSavedLayouts] = useState<SavedLayout[]>(() =>
    savedLayoutStorage ? loadSavedLayouts(savedLayoutStorage) : [],
  )

  const activePane = panes[activeIndex] ?? INITIAL_PANE
  const symbol = activePane.symbol
  const timeframe = activePane.interval
  const activeSnapshot = snapshots[activePane.id]
  const drawings = useSyncExternalStore(drawingStore.subscribe, () => drawingStore.get(symbol))

  const controllers = useRef(new Map<string, ChartController>())
  const activeIdRef = useRef(activePane.id)
  useEffect(() => {
    activeIdRef.current = activePane.id
  }, [activePane.id])
  const activeChart = () => controllers.current.get(activeIdRef.current)
  const syncRef = useRef(layoutSync)
  useEffect(() => {
    syncRef.current = layoutSync
    // Switching a link off takes effect now, not at the next pointer move.
    for (const controller of controllers.current.values()) {
      if (!layoutSync.crosshair) controller.showCrosshair(null)
      if (!layoutSync.time && !layoutSync.dateRange) controller.stopFollowing()
    }
  }, [layoutSync])
  const unlink = useRef(new Map<string, () => void>())
  const handleController = useCallback((paneId: string, controller: ChartController | null) => {
    unlink.current.get(paneId)?.()
    unlink.current.delete(paneId)
    if (!controller) {
      controllers.current.delete(paneId)
      return
    }
    controllers.current.set(paneId, controller)
    unlink.current.set(
      paneId,
      joinSync(controller, () => controllers.current.values(), () => syncRef.current),
    )
  }, [])

  const watchlistStore = useMemo(() => browserWatchlistStore(), [])
  const [watchlist, setWatchlist] = useState<string[]>(() => watchlistStore.load())

  const { width: panelWidth, startResize, resizeBy, resizeTo } = usePanelWidth()

  const alertStore = useMemo(() => browserAlertStore(), [])
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => alertStore.load().alerts)
  const [alertEvents, setAlertEvents] = useState<AlertEvent[]>(() => alertStore.load().events)
  const previousPrices = useRef<Record<string, number>>({})
  const quoteRefs = useRef<Record<string, Quote>>({})
  const paneCandles = useRef<Record<string, Candle>>({})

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

  useEffect(() => {
    let cancelled = false
    void fetchExchange().then((info) => {
      if (!cancelled) setExchange(info)
    })
    return () => {
      cancelled = true
    }
  }, [])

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
    if (!indicatorStorage) return
    saveIndicatorSettings(indicatorStorage, indicators)
  }, [indicators, indicatorStorage])

  useEffect(() => {
    if (!savedLayoutStorage) return
    saveSavedLayouts(savedLayoutStorage, savedLayouts)
  }, [savedLayouts, savedLayoutStorage])

  useEffect(() => {
    alertStore.save({ alerts, events: alertEvents })
  }, [alerts, alertEvents, alertStore])

  // Alerts are checked on fresh observations only: a newly polled quote or a
  // new live candle from any pane. Each observation is evaluated in order, so
  // two panes on the same symbol cannot hide each other's crossing.
  useEffect(() => {
    const observations: { symbol: string; price: number }[] = []

    const liveSymbols = new Set<string>()
    for (const snapshot of Object.values(snapshots)) {
      if (snapshot.replay) continue
      if (snapshot.stream === 'live' && snapshot.lastCandle) {
        liveSymbols.add(snapshot.symbol)
      }
    }

    const freshQuoteSymbols = new Set<string>()
    for (const quote of Object.values(quotes)) {
      if (quoteRefs.current[quote.symbol] === quote) continue
      quoteRefs.current[quote.symbol] = quote
      // A live pane feed is newer than a daily quote for the same symbol.
      if (liveSymbols.has(quote.symbol)) continue
      freshQuoteSymbols.add(quote.symbol)
      observations.push({ symbol: quote.symbol, price: quote.price })
    }

    for (const [paneId, snapshot] of Object.entries(snapshots)) {
      // Replay candles are history, not fresh market observations; stepping
      // them must never fire or seed an alert.
      if (snapshot.replay) continue
      const candle = snapshot.lastCandle
      if (!candle) continue
      const before = paneCandles.current[paneId]
      if (before === candle) continue
      paneCandles.current[paneId] = candle
      // The first candle after a mount is history, not a new market sample, but
      // it can seed the comparison baseline when no quote is fresh for it.
      if (before === undefined) {
        if (
          previousPrices.current[snapshot.symbol] === undefined &&
          !freshQuoteSymbols.has(snapshot.symbol)
        ) {
          previousPrices.current[snapshot.symbol] = candle.close
        }
        continue
      }
      observations.push({ symbol: snapshot.symbol, price: candle.close })
    }

    if (observations.length === 0) return

    const now = Date.now()
    const triggers: AlertTrigger[] = []
    const fired = new Set<string>()

    for (const observation of observations) {
      const hits = checkAlerts(
        alerts,
        { [observation.symbol]: observation.price },
        previousPrices.current,
        now,
      )
      previousPrices.current[observation.symbol] = observation.price
      for (const hit of hits) {
        if (fired.has(hit.alertId)) continue
        fired.add(hit.alertId)
        triggers.push(hit)
      }
    }

    if (triggers.length === 0) return

    const byId = new Map(triggers.map((trigger) => [trigger.alertId, trigger]))
    // Market prices are the external event driving this effect.
    // oxlint-disable-next-line react/set-state-in-effect
    setAlerts((current) =>
      current.map((alert) => {
        const trigger = byId.get(alert.id)
        return trigger ? { ...alert, status: 'triggered', triggeredAt: trigger.time } : alert
      }),
    )
    // oxlint-disable-next-line react/set-state-in-effect
    setAlertEvents(
      (current) =>
        [
          ...triggers.flatMap((trigger) => {
            const alert = alerts.find((candidate) => candidate.id === trigger.alertId)
            if (!alert) return []
            return [
              {
                id: randomId(),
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
  }, [alerts, quotes, snapshots])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      // Also from the chat box, where the hint to press Escape is read.
      if (event.key === 'Escape') setPicking(false)
      if (event.defaultPrevented || isEditableTarget(event.target)) return
      // Menus, dialogs and the panel resizer own their keys.
      const owned = '[role="dialog"], [role="menu"], [role="separator"]'
      if (event.target instanceof Element && event.target.closest(owned)) return

      const next = toolForShortcut(event)
      if (next) {
        event.preventDefault()
        const sheetOpen = document.querySelector('.mobile-sheet') !== null
        setTool(next)
        setToolRailOpen(false)
        // Shortcut selection must clear the same hidden/locked state as the
        // rail and sheet; otherwise the tool is selected but every tap is
        // ignored by a chart with drawings switched off.
        setDrawingsHidden(false)
        setLocked(false)
        if (sheetOpen) {
          document.querySelector<HTMLButtonElement>('[data-drawing-tools]')?.focus()
        }
        return
      }

      if (event.key === 'Escape') setTool('cursor')
      // Exactly one chart, the active one, acts on a key.
      if (activeChart()?.handleKey(event)) event.preventDefault()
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
    replacePanes(panes.map((pane, index) => (index !== activeIndex && !sync ? pane : { ...pane, ...patch })))
  }

  /** Swaps in edited panes and drops what was cached for the ones that changed. */
  function replacePanes(next: PaneConfig[]) {
    const changed = new Set(next.filter((pane, i) => pane !== panes[i]).map((pane) => pane.id))
    if (changed.size === 0) return

    setPanes(next)
    setSnapshots((current) => {
      const kept = { ...current }
      for (const id of changed) delete kept[id]
      return kept
    })
    for (const id of changed) delete paneCandles.current[id]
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

  /** Swap the whole grid in one place, dropping snapshots for removed panes. */
  function applyPanes(next: PaneConfig[], nextActiveIndex: number) {
    // A retained id can point at a different market after applying a layout;
    // its old snapshot and alert baseline would belong to the previous symbol.
    const changed = new Set(
      next
        .filter((pane) => {
          const previous = panes.find((candidate) => candidate.id === pane.id)
          return previous?.symbol !== pane.symbol || previous?.interval !== pane.interval
        })
        .map((pane) => pane.id),
    )

    setPanes(next)
    setActiveIndex(nextActiveIndex)
    setRangeCommand(null)
    setSnapshots((current) => {
      const ids = new Set(next.map((pane) => pane.id))
      const kept: Record<string, PaneSnapshot> = {}
      for (const [id, snapshot] of Object.entries(current)) {
        if (ids.has(id) && !changed.has(id)) kept[id] = snapshot
      }
      return kept
    })
    for (const id of Object.keys(paneCandles.current)) {
      if (!next.some((pane) => pane.id === id) || changed.has(id)) delete paneCandles.current[id]
    }
  }

  function handleLayout(count: LayoutCount) {
    const next = panes.slice(0, count)
    const base = panes[activeIndex] ?? panes[0] ?? INITIAL_PANE
    while (next.length < count) {
      next.push({ id: '', symbol: base.symbol, interval: base.interval })
    }

    applyPanes(withPaneIds(next), Math.min(activeIndex, count - 1))
  }

  function handleSaveLayout(name: string) {
    setSavedLayouts((current) =>
      saveNamedLayout(current, {
        name,
        panes: panes.map((pane) => ({ symbol: pane.symbol, interval: pane.interval })),
        sync: layoutSync,
      }),
    )
  }

  function handleApplySavedLayout(id: string) {
    const saved = savedLayouts.find((layout) => layout.id === id)
    if (!saved) return

    const next = saved.panes.map((pane, index) => ({
      id: `pane-${index + 1}`,
      symbol: pane.symbol,
      interval: pane.interval,
    }))
    applyPanes(next, 0)
    setLayoutSync({ ...saved.sync })
  }

  function handleDeleteSavedLayout(id: string) {
    setSavedLayouts((current) => removeSavedLayout(current, id))
  }

  function toggleSync(key: LayoutSyncKey) {
    setLayoutSync((current) => ({ ...current, [key]: !current[key] }))
  }

  function handleRange(preset: RangePreset): RangeCommand {
    rangeNonce.current += 1
    const command = { paneId: activePane.id, preset, nonce: rangeNonce.current, withdrawal: new AbortController() }
    setRangeCommand(command)
    const interval = PRESET_INTERVAL[preset]
    // Changing the timeframe rebuilds the pane, which would end its replay.
    if (replayingRef.current.has(activePane.id)) return command
    if (interval !== timeframe) updateActivePane({ interval }, layoutSync.interval)
    return command
  }

  function handleChartType(next: ChartType) {
    setChartType(next)
    try {
      window.localStorage.setItem(CHART_TYPE_KEY, next)
    } catch {
      // Private mode: the choice lasts for this session.
    }
  }

  function sendReplay(paneId: string, action: ReplayAction, speed?: ReplayCommand['speed']) {
    setReplayCommands((current) => ({
      ...current,
      [paneId]: { nonce: (current[paneId]?.nonce ?? 0) + 1, action, ...(speed ? { speed } : {}) },
    }))
  }

  function toggleReplay() {
    sendReplay(activePane.id, 'toggle')
  }

  /** Saves the active chart, drawings included, as a PNG. */
  function saveScreenshot(): boolean {
    const chart = activeChart()
    if (!chart) return false
    chart
      .snapshot()
      .toBlob((blob) => {
        if (!blob) return
        const link = document.createElement('a')
        link.href = URL.createObjectURL(blob)
        link.download = `${symbol}-${timeframe}-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.png`
        link.click()
        URL.revokeObjectURL(link.href)
      })
    return true
  }

  function handleZoom(factor: number) {
    activeChart()?.zoomBy(factor)
  }

  function handleDrawingTool(next: Tool) {
    setTool(next)
    setToolRailOpen(false)
    // Hidden or locked drawings make the layer ignore pointer events. Choosing
    // a tool is a request to work on them, so clear the state that would make
    // every tap look broken.
    if (next !== 'cursor') {
      setDrawingsHidden(false)
      setLocked(false)
    }
  }

  function cycleMagnet() {
    setMagnet((current) => (current === 'off' ? 'weak' : current === 'weak' ? 'strong' : 'off'))
  }

  function toggleKeepDrawing() {
    setKeepDrawing((current) => !current)
  }

  function toggleDrawingsLocked() {
    const next = !locked
    setLocked(next)
    if (next) setTool('cursor')
  }

  function toggleDrawingsHidden() {
    const next = !drawingsHidden
    setDrawingsHidden(next)
    if (next) setTool('cursor')
  }

  /** Locked drawings survive "remove all". */
  function clearDrawings() {
    const kept = drawings.filter((drawing) => drawing.locked)
    if (kept.length !== drawings.length) drawingStore.commit(symbol, kept)
  }

  function removeDrawing(id: string) {
    drawingStore.commit(symbol, drawings.filter((drawing) => drawing.id !== id || drawing.locked))
  }

  const [agentNotice, setAgentNotice] = useState<{ id: number; message: string } | null>(null)
  const candlesShowing = (market: string) =>
    panes.map((pane) => snapshots[pane.id]).find((snapshot) => snapshot?.symbol === market)?.candles
  const revertAssistant = useAgentBridge(
    {
      symbol,
      interval: timeframe,
      candles: activeSnapshot?.candles ?? [],
      candlesFor: candlesShowing,
      ready: () => panes.every((pane) => (snapshots[pane.id]?.candles.length ?? 0) > 0),
      store: drawingStore,
      reveal(market, ids) {
        // Drawings switched off would make the assistant look like it did nothing.
        setDrawingsHidden(false)
        for (const controller of controllers.current.values()) controller.reveal(market, ids)
      },
      notify(message) {
        setAgentNotice((current) => ({ id: (current?.id ?? 0) + 1, message }))
      },
      newId: () => `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    },
    {
      charts: panes.map((pane) => ({
        id: pane.id,
        symbol: pane.symbol,
        interval: pane.interval,
        lastCandle: snapshots[pane.id]?.lastCandle,
        candles: snapshots[pane.id]?.candles,
        replaying: snapshots[pane.id]?.replay ?? false,
      })),
      active: activeIndex,
      sync: layoutSync,
      chartType,
      indicators,
      watchlist,
      alerts,
      savedLayouts,
      panel,
      drawing: { hidden: drawingsHidden, locked, magnet, tool, keepDrawing },
      store: drawingStore,
      setCharts(charts, active, sync) {
        // Changing only the links leaves the charts, and a drawing in progress, alone.
        const same =
          active === activeIndex &&
          charts.length === panes.length &&
          charts.every((chart, i) => chart.symbol === panes[i]?.symbol && chart.interval === panes[i]?.interval)
        if (!same) {
          setTool('cursor')
          applyPanes(
            withPaneIds(charts),
            active,
          )
        }
        if (sync) setLayoutSync(sync)
      },
      setChartType: handleChartType,
      setIndicators,
      setWatchlist,
      setAlerts,
      setSavedLayouts,
      setPanel,
      setPanelWidth: resizeTo,
      setDrawing(next) {
        setDrawingsHidden(next.hidden)
        setLocked(next.locked)
        setMagnet(next.magnet)
        setKeepDrawing(next.keepDrawing)
        // Placing needs visible, unlocked drawings.
        setTool(next.hidden || next.locked ? 'cursor' : next.tool)
      },
      view: (index) => controllers.current.get(panes[index]?.id ?? ''),
      showRange(range) {
        const command = handleRange(range)
        return rangeWaiter.wait(command.nonce, () => {
          command.withdrawal.abort()
          setRangeCommand((current) => (current?.nonce === command.nonce ? null : current))
        })
      },
      replay(index, action, speed) {
        const pane = panes[index]
        if (pane) sendReplay(pane.id, action, speed)
      },
      screenshot: saveScreenshot,
    },
  )

  // A replaced pane can still finish an old command, so match the command itself.
  const handleRangeApplied = useCallback((paneId: string, nonce: number, applied: boolean) => {
    rangeWaiter.finished(nonce, applied)
    setRangeCommand((current) =>
      current && current.paneId === paneId && current.nonce === nonce ? null : current,
    )
  }, [rangeWaiter])

  const handleReplayChange = useCallback((paneId: string, replaying: boolean) => {
    if (replaying) replayingRef.current.add(paneId)
    else replayingRef.current.delete(paneId)
  }, [])

  function openIndicatorSettings(opener?: HTMLElement) {
    // A menu item is gone once its popover closes, so prefer the menu's button.
    indicatorOpenerRef.current =
      opener ??
      document.querySelector<HTMLElement>('[data-popover-trigger][aria-expanded="true"]') ??
      (document.activeElement as HTMLElement | null)
    setIndicatorDialog(true)
  }

  function closeIndicatorSettings() {
    setIndicatorDialog(false)
    indicatorOpenerRef.current?.focus()
    indicatorOpenerRef.current = null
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
      id: randomId(),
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

  const panesRef = useRef(panes)
  useEffect(() => {
    panesRef.current = panes
  }, [panes])
  useEffect(
    () =>
      keepJournal(paperStore, {
        mode: 'live',
        // Only a chart of that market makes a picture of the trade.
        chartFor: (market) => {
          // A replaying chart shows the past, not the market the trade was made in.
          const pane = panesRef.current.find(
            (candidate) => candidate.symbol === market && !replayingRef.current.has(candidate.id),
          )
          return pane && controllers.current.get(pane.id)
        },
      }),
    [],
  )

  function reviewTrades(trade: Trade | null) {
    setPanel('agent')
    if (!trade) {
      chat.send('Review my trading from the journal. What habits do you see, and what should I change?')
      return
    }
    const { image: _image, ...facts } = trade
    chat.send('Review this trade: the entry, the exit and where I put the stop.', {
      label: `${trade.symbol} ${trade.side} trade`,
      context: `this trade from their journal: ${JSON.stringify(facts)}. Read candles around it (get_candles) before judging`,
    })
  }

  function coachPractice(session: string) {
    const trades = journalStore
      .get()
      .filter((trade) => trade.id.startsWith(`replay:${session}:`))
      .map(({ image: _image, ...trade }) => trade)
    if (trades.length === 0) return
    setPanel('agent')
    const market = trades[0]?.symbol
    chat.send(
      'Coach me on this practice session: go over my entries, exits and stop placement, and give me one thing to work on.',
      {
        label: `${market} practice · ${trades.length === 1 ? '1 trade' : `${trades.length} trades`}`,
        context:
          `their bar replay practice on the ${timeframe} chart: ${JSON.stringify(trades.slice(0, 20))}. ` +
          'Times are those of the replayed bars. Read candles around each trade (get_candles with end_time) before judging it',
      },
    )
  }

  function askAboutScan(scan: Scan) {
    setPanel('agent')
    chat.send('Which of these are worth a look, and why? Check their candles first.', {
      label: `Scan · ${scan.results.length} markets · ${scan.interval}`,
      context: `a watchlist scan on the ${scan.interval} chart: ${JSON.stringify(scan.results.slice(0, 12))}`,
    })
  }

  // The daily scan runs from this tab, so it needs OpenView to be open.
  const watchlistRef = useRef(watchlist)
  useEffect(() => {
    watchlistRef.current = watchlist
  }, [watchlist])
  useEffect(() => {
    let running = false
    function runDue() {
      const state = scanStore.get()
      const now = new Date()
      if (running || !scanDue(state, now) || watchlistRef.current.length === 0) return
      running = true
      void scanWatchlist(watchlistRef.current, state.interval)
        .then((scan) => {
          // Nothing could be read, as when offline: try again shortly.
          if (scan.scanned === 0) return
          if (scanStore.get().daily === state.daily) scanStore.update({ ranOn: dayOf(now) })
          setAgentNotice((current) => ({
            id: (current?.id ?? 0) + 1,
            message: `Daily scan: ${scan.results.length} of ${scan.scanned} markets worth a look`,
          }))
        })
        .finally(() => {
          running = false
        })
    }
    runDue()
    const timer = window.setInterval(runDue, 30_000)
    return () => window.clearInterval(timer)
  }, [])

  // The active chart first; every pane keeps its own stream as well.
  usePaperFeed(
    [symbol, ...panes.map((pane) => pane.symbol)],
    new Set(panes.map((pane) => `${pane.symbol}:${pane.interval}`)).size,
  )
  const [orderSide, setOrderSide] = useState<Side>('buy')
  function openOrder(side: Side) {
    setOrderSide(side)
    setPanel('trade')
  }

  // Fills can happen while nobody is looking at the account.
  const fills = usePaperAccount().fills
  const announced = useRef(fills[0]?.id)
  useEffect(() => {
    const message = announceFills(fills, announced.current)
    announced.current = fills[0]?.id
    // A fill is the external event driving this effect.
    // oxlint-disable-next-line react/set-state-in-effect
    if (message) setAgentNotice((current) => ({ id: (current?.id ?? 0) + 1, message }))
  }, [fills])

  const layout = layoutForCount(panes.length as LayoutCount)

  return (
    <div className="app" inert={phone && toolRailOpen ? true : undefined}>
      <TopBar
        symbol={symbol}
        interval={timeframe}
        drawingsHidden={drawingsHidden}
        chartType={chartType}
        onChartType={handleChartType}
        onReplay={toggleReplay}
        onScreenshot={saveScreenshot}
        exchange={exchange}
        onSymbol={handleSymbol}
        onInterval={handleTimeframe}
        onIndicatorSettings={openIndicatorSettings}
        onUndo={() => drawingStore.undo(symbol)}
        onRedo={() => drawingStore.redo(symbol)}
        onFullscreen={toggleFullscreen}
        onToggleDrawings={toggleDrawingsHidden}
        onAlerts={() => setPanel('alerts')}
        onPanel={setPanel}
        onTools={() => {
          setMobileMenuOpen(false)
          setToolRailOpen(true)
        }}
        layout={panes.length as LayoutCount}
        sync={layoutSync}
        savedLayouts={savedLayouts}
        onLayout={handleLayout}
        onSync={toggleSync}
        onSaveLayout={handleSaveLayout}
        onApplySavedLayout={handleApplySavedLayout}
        onDeleteSavedLayout={handleDeleteSavedLayout}
      />

      <div className="workspace">
        <ToolRail
          tool={tool}
          magnet={magnet}
          keepDrawing={keepDrawing}
          locked={locked}
          hidden={drawingsHidden}
          onTool={handleDrawingTool}
          onCycleMagnet={cycleMagnet}
          onToggleKeep={toggleKeepDrawing}
          onToggleLock={toggleDrawingsLocked}
          onToggleHidden={toggleDrawingsHidden}
          onZoom={handleZoom}
          onClearAll={clearDrawings}
        />

        {phone && toolRailOpen && (
          <MobileDrawingsSheet
            tool={tool}
            magnet={magnet}
            keepDrawing={keepDrawing}
            locked={locked}
            hidden={drawingsHidden}
            onClose={() => setToolRailOpen(false)}
            onTool={handleDrawingTool}
            onCycleMagnet={cycleMagnet}
            onToggleKeep={toggleKeepDrawing}
            onToggleLock={toggleDrawingsLocked}
            onToggleHidden={toggleDrawingsHidden}
            onZoom={handleZoom}
            onClearAll={clearDrawings}
          />
        )}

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
                chartType={chartType}
                replayCommand={replayCommands[pane.id]}
                tool={tool}
                magnet={magnet}
                hidden={drawingsHidden}
                locked={locked}
                indicators={indicators}
                exchangeLabel={exchange.label}
                rangeCommand={rangeCommand?.paneId === pane.id ? rangeCommand : null}
                onActivate={handleActivate}
                onSnapshot={handleSnapshot}
                onRangeApplied={handleRangeApplied}
                onReplayChange={handleReplayChange}
                onController={handleController}
                onTrade={openOrder}
                onPickCancel={() => setPicking(false)}
                {...(chat.status?.enabled && !chat.busy ? { onCoach: coachPractice } : {})}
                onPick={
                  picking && panel === 'agent'
                    ? (next) => {
                        setPointed(next)
                        setPicking(false)
                      }
                    : undefined
                }
                onToolDone={() => {
                  if (!keepDrawing) setTool('cursor')
                }}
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

          <AccountPanel
            onSelectSymbol={handleSymbol}
            {...(chat.status?.enabled && !chat.busy ? { onReview: reviewTrades } : {})}
          />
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

        {panel === 'trade' && (
          <OrderPanel
            key={symbol}
            symbol={symbol}
            side={orderSide}
            onSide={setOrderSide}
            width={panelWidth}
            onClose={() => setPanel(null)}
          />
        )}

        {panel === 'agent' && (
          <AgentPanel width={panelWidth} chat={chat}
            onUndo={revertAssistant}
            pointing={{
              value: pointed,
              picking,
              toggle: () => {
                setTool('cursor')
                setPicking((current) => !current)
              },
              clear: () => setPointed(null),
            }}
            onClose={() => {
              setPicking(false)
              setPanel(null)
            }}
          />
        )}

        {panel === 'watchlist' && (
          <WatchlistPanel
            width={panelWidth}
            symbols={watchlist}
            quotes={quotes}
            loading={quotesLoading}
            selected={symbol}
            exchangeLabel={exchange.label}
            onSelect={handleSymbol}
            onAdd={addToWatchlist}
            onRemove={removeFromWatchlist}
            onClose={() => setPanel(null)}
            onOpenScan={(market, interval) =>
              replacePanes(patchPanes(panes, activeIndex, { symbol: market, interval }, layoutSync))
            }
            {...(chat.status?.enabled && !chat.busy ? { onAskScan: askAboutScan } : {})}
          />
        )}

        {panel === 'objects' && (
          <ObjectTreePanel
            width={panelWidth}
            symbol={symbol}
            interval={timeframe}
            exchangeLabel={exchange.label}
            overlays={activeSnapshot?.overlays ?? []}
            drawings={drawings}
            candle={activeSnapshot?.candle}
            index={activeSnapshot?.index ?? -1}
            canEditDrawings={(activeSnapshot?.candles.length ?? 0) > 0}
            onRemoveDrawing={removeDrawing}
            onClearDrawings={clearDrawings}
            onClose={() => setPanel(null)}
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
            onClose={() => setPanel(null)}
          />
        )}

        <RightRail panel={panel} onPanel={setPanel} />
      </div>

      {phone && (
        <>
          <MobileNav
            view={panel === 'watchlist' ? 'watchlist' : 'chart'}
            menuOpen={mobileMenuOpen}
            onWatchlist={() => {
              setMobileMenuOpen(false)
              setPanel((current) => (current === 'watchlist' ? null : 'watchlist'))
            }}
            onChart={() => {
              setMobileMenuOpen(false)
              setPanel(null)
            }}
            onMenu={() => {
              setToolRailOpen(false)
              setMobileMenuOpen((current) => !current)
            }}
          />
          <MobileMenu
            open={mobileMenuOpen}
            onClose={() => setMobileMenuOpen(false)}
            onAssistant={() => setPanel('agent')}
            onWatchlist={() => setPanel('watchlist')}
            onAlerts={() => setPanel('alerts')}
            onObjects={() => setPanel('objects')}
            onTrade={() => setPanel('trade')}
            onIndicators={openIndicatorSettings}
            onDrawings={() => setToolRailOpen(true)}
            onFullscreen={toggleFullscreen}
          />
        </>
      )}

      {indicatorDialog && (
        <IndicatorSettingsDialog
          settings={indicators}
          onChange={setIndicators}
          onClose={closeIndicatorSettings}
        />
      )}
      {agentNotice && <AgentToast key={agentNotice.id} message={agentNotice.message} />}
    </div>
  )
}

function sameSnapshot(a: PaneSnapshot, b: PaneSnapshot): boolean {
  return (
    a.candles === b.candles &&
    a.candle === b.candle &&
    a.index === b.index &&
    a.preset === b.preset &&
    a.overlays === b.overlays &&
    a.lastCandle === b.lastCandle &&
    a.stream === b.stream
  )
}
