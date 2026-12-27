import { INTERVALS, type ExchangeSummary, type Interval } from '@openview/shared'
import { CHART_TYPES, type ChartType } from '../chart/chartTypes'
import type { LayoutCount, LayoutSync, LayoutSyncKey } from '../chart/layouts'
import { useState, useMemo, useRef, type FormEvent } from 'react'
import {
  indicatorLabel,
  type IndicatorId,
  type IndicatorSettings,
} from '../data/indicatorSettings'
import {
  browserSymbolStorage,
  loadRecentSymbols,
  pushRecentSymbol,
  saveRecentSymbols,
  searchSymbols,
  symbolEntry,
  SYMBOL_CATEGORIES,
  type SymbolEntry,
  type SymbolFilter,
} from '../data/symbolSearch'
import type { SavedLayout } from '../data/savedLayouts'
import { describeSymbol, symbolAccent } from '../data/symbols'
import { intervalName } from '../lib/format'
import type { SidePanelId } from '../sidePanels'
import { Icon } from './Icon'
import { LayoutMenu } from './LayoutMenu'
import { Popover } from './Popover'
import './TopBar.css'

interface TopBarProps {
  symbol: string
  interval: Interval
  indicators: IndicatorSettings
  drawingsHidden: boolean
  chartType: ChartType
  onChartType: (type: ChartType) => void
  onReplay: () => void
  onScreenshot: () => void
  exchange: ExchangeSummary
  onSymbol: (symbol: string) => void
  onInterval: (interval: Interval) => void
  onToggleIndicator: (id: IndicatorId) => void
  onIndicatorSettings: () => void
  onUndo: () => void
  onRedo: () => void
  onFullscreen: () => void
  onToggleDrawings: () => void
  onAlerts: () => void
  onPanel: (panel: SidePanelId | null) => void
  onTools: () => void
  layout: LayoutCount
  sync: LayoutSync
  savedLayouts: readonly SavedLayout[]
  onLayout: (count: LayoutCount) => void
  onSync: (key: LayoutSyncKey) => void
  onSaveLayout: (name: string) => void
  onApplySavedLayout: (id: string) => void
  onDeleteSavedLayout: (id: string) => void
}

type OpenMenu = 'symbol' | 'interval' | 'style' | 'indicators' | 'layout' | 'more' | null

const OVERLAY_ITEMS: readonly { id: IndicatorId; color: string }[] = [
  { id: 'sma', color: '#58a6ff' },
  { id: 'ema', color: '#f0b90b' },
  { id: 'bb', color: '#45b7a8' },
  { id: 'vwap', color: '#f06595' },
  { id: 'volume', color: '#787b86' },
]

const PANE_ITEMS: readonly { id: IndicatorId; color: string }[] = [
  { id: 'rsi', color: '#a371f7' },
  { id: 'stoch', color: '#f2a65a' },
  { id: 'atr', color: '#ef6f6c' },
  { id: 'macd', color: '#58a6ff' },
]

/** Top chrome: symbol, interval, chart style, indicators and workspace actions. */
export function TopBar({
  symbol,
  interval,
  indicators,
  drawingsHidden,
  chartType,
  onChartType,
  onReplay,
  onScreenshot,
  exchange,
  onSymbol,
  onInterval,
  onToggleIndicator,
  onIndicatorSettings,
  onUndo,
  onRedo,
  onFullscreen,
  onToggleDrawings,
  onAlerts,
  onPanel,
  onTools,
  layout,
  sync,
  savedLayouts,
  onLayout,
  onSync,
  onSaveLayout,
  onApplySavedLayout,
  onDeleteSavedLayout,
}: TopBarProps) {
  const [menu, setMenu] = useState<OpenMenu>(null)
  const symbolTriggerRef = useRef<HTMLButtonElement>(null)
  const layoutTriggerRef = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState('')
  const [symbolFilter, setSymbolFilter] = useState<SymbolFilter>('all')
  const symbolStorage = useMemo(() => browserSymbolStorage(), [])
  const [recentSymbols, setRecentSymbols] = useState<string[]>(() =>
    symbolStorage ? loadRecentSymbols(symbolStorage) : [],
  )

  const info = describeSymbol(symbol)

  function toggle(next: OpenMenu) {
    // Every open starts from a clean search and the full catalogue.
    if (next === 'symbol') {
      setQuery('')
      setSymbolFilter('all')
    }
    setMenu((current) => (current === next ? null : next))
  }

  function applySavedLayout(id: string) {
    onApplySavedLayout(id)
    setMenu(null)
    // The applied row unmounts with the menu; return focus to its trigger.
    requestAnimationFrame(() => layoutTriggerRef.current?.focus())
  }

  function chooseSymbol(next: string) {
    onSymbol(next)
    const updated = pushRecentSymbol(recentSymbols, next)
    setRecentSymbols(updated)
    if (symbolStorage) saveRecentSymbols(symbolStorage, updated)
    setMenu(null)
    setQuery('')
    // The clicked row unmounts with the menu; park focus back on the trigger
    // after React has committed the closed state.
    requestAnimationFrame(() => symbolTriggerRef.current?.focus())
  }

  function handleSymbolSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = query.trim().toUpperCase()
    if (next) chooseSymbol(next)
  }

  const matches = searchSymbols(query, symbolFilter)
  const showRecents = query.trim() === '' && symbolFilter === 'all'
  const recentEntries = showRecents ? recentSymbols.map(symbolEntry) : []
  const pinned = new Set(recentEntries.map((entry) => entry.symbol))
  const results = matches.filter((entry) => !pinned.has(entry.symbol))
  const groupLabel =
    query.trim() !== ''
      ? 'Matches'
      : symbolFilter === 'all'
        ? 'All symbols'
        : SYMBOL_CATEGORIES.find((category) => category.id === symbolFilter)?.label ?? 'Symbols'

  function symbolRow(entry: SymbolEntry) {
    return (
      <button
        key={entry.symbol}
        type="button"
        className={entry.symbol === symbol ? 'symbol-result is-active' : 'symbol-result'}
        aria-current={entry.symbol === symbol ? 'true' : undefined}
        onClick={() => chooseSymbol(entry.symbol)}
      >
        <span
          className="symbol-result-dot"
          style={{ background: symbolAccent(entry.symbol) }}
          aria-hidden="true"
        />
        <span className="symbol-result-copy">
          <span className="symbol-result-base">{entry.base}</span>
          <span className="symbol-result-name">{entry.name}</span>
        </span>
        <span className="symbol-result-pair">{entry.symbol}</span>
      </button>
    )
  }

  return (
    <header className="topbar">
      <div className="topbar-group">
        <span className="brand-mark" aria-hidden="true" />

        <div className="menu-anchor">
          <button
            type="button"
            className="symbol-button"
            ref={symbolTriggerRef}
            data-popover-trigger
            aria-haspopup="dialog"
            aria-expanded={menu === 'symbol'}
            aria-label={`Symbol ${symbol}`}
            onClick={() => toggle('symbol')}
          >
            <span className="symbol-dot" style={{ background: 'var(--up)' }} aria-hidden="true" />
            <span className="symbol-code">{info.base || symbol}</span>
            <span className="symbol-quote">{info.quote}</span>
            <Icon name="chevronDown" size={14} />
          </button>
          <Popover open={menu === 'symbol'} onClose={() => setMenu(null)} label="Change symbol">
            <form className="symbol-popover" onSubmit={handleSymbolSubmit}>
              <div className="symbol-search">
                <Icon name="search" size={15} />
                <input
                  id="symbol-input"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search BTC, Bitcoin, SOL…"
                  aria-label="Search symbols"
                  spellCheck={false}
                  autoComplete="off"
                  maxLength={24}
                  autoFocus
                />
                <button type="submit" className="symbol-load" disabled={query.trim() === ''}>
                  Load
                </button>
              </div>

              <div className="symbol-filters" role="group" aria-label="Symbol categories">
                {SYMBOL_CATEGORIES.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    className={
                      category.id === symbolFilter ? 'symbol-filter is-active' : 'symbol-filter'
                    }
                    aria-pressed={category.id === symbolFilter}
                    onClick={() => setSymbolFilter(category.id)}
                  >
                    {category.label}
                  </button>
                ))}
              </div>

              <div className="symbol-results" aria-label="Symbols">
                {recentEntries.length > 0 && <p className="symbol-group">Recent</p>}
                {recentEntries.map(symbolRow)}
                <p className="symbol-group">{groupLabel}</p>
                {results.map(symbolRow)}
                {results.length === 0 && recentEntries.length === 0 && (
                  <p className="symbol-empty">
                    No catalogue match. Press Load to use “{query.trim().toUpperCase()}” as an
                    exchange pair.
                  </p>
                )}
              </div>

              <p className="popover-hint">
                {exchange.symbolHint}; the catalogue is a shortcut, not a limit.
              </p>
            </form>
          </Popover>
        </div>

        <span className="topbar-divider topbar-wide" aria-hidden="true" />

        <div className="menu-anchor">
          <button
            type="button"
            className="topbar-action interval-button"
            data-popover-trigger
            aria-haspopup="menu"
            aria-expanded={menu === 'interval'}
            onClick={() => toggle('interval')}
          >
            <span className="interval-short">{interval}</span>
            <Icon name="chevronDown" size={14} />
          </button>
          <Popover
            open={menu === 'interval'}
            onClose={() => setMenu(null)}
            className="menu-list"
            label="Interval"
          >
            <p className="menu-heading">Time interval</p>
            {INTERVALS.map((option) => (
              <button
                key={option}
                type="button"
                className={option === interval ? 'menu-row is-selected' : 'menu-row'}
                aria-pressed={option === interval}
                onClick={() => {
                  onInterval(option)
                  setMenu(null)
                }}
              >
                <span>{intervalName(option)}</span>
                <span className="menu-row-meta">{option}</span>
              </button>
            ))}
                      </Popover>
        </div>

        <div className="menu-anchor topbar-wide">
          <button
            type="button"
            className="icon-button"
            data-popover-trigger
            title="Chart style"
            aria-haspopup="menu"
            aria-expanded={menu === 'style'}
            onClick={() => toggle('style')}
          >
            <Icon name="candle" size={19} />
          </button>
          <Popover
            open={menu === 'style'}
            onClose={() => setMenu(null)}
            className="menu-list style-menu"
            label="Chart style"
          >
            <p className="menu-heading">Chart style</p>
            {CHART_TYPES.map((type) => (
              <button
                key={type.id}
                type="button"
                className={type.id === chartType ? 'menu-row is-selected' : 'menu-row'}
                aria-pressed={type.id === chartType}
                onClick={() => {
                  onChartType(type.id)
                  setMenu(null)
                }}
              >
                <Icon name={type.id === 'candles' || type.id === 'hollow' || type.id === 'heikin-ashi' || type.id === 'bars' ? 'candle' : 'indicator'} size={17} />
                <span>{type.label}</span>
                {type.id === chartType && <Icon name="check" size={15} />}
              </button>
            ))}
          </Popover>
        </div>

        <span className="topbar-divider topbar-wide" aria-hidden="true" />

        <div className="menu-anchor topbar-wide">
          <button
            type="button"
            className="topbar-action"
            data-popover-trigger
            aria-haspopup="menu"
            aria-expanded={menu === 'indicators'}
            onClick={() => toggle('indicators')}
          >
            <Icon name="indicator" size={18} />
            Indicators
            <Icon name="chevronDown" size={14} />
          </button>
          <Popover
            open={menu === 'indicators'}
            onClose={() => setMenu(null)}
            className="menu-list"
            label="Indicators"
          >
            <p className="menu-heading">Overlays</p>
            {OVERLAY_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="menu-row"
                aria-pressed={indicators[item.id].enabled}
                onClick={() => onToggleIndicator(item.id)}
              >
                <span className="legend-swatch" style={{ background: item.color }} aria-hidden="true" />
                <span>{indicatorLabel(indicators, item.id)}</span>
                <Icon name="check" size={15} className={indicators[item.id].enabled ? '' : 'is-hidden'} />
              </button>
            ))}
            <p className="menu-heading">Panes</p>
            {PANE_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="menu-row"
                aria-pressed={indicators[item.id].enabled}
                onClick={() => onToggleIndicator(item.id)}
              >
                <span className="legend-swatch" style={{ background: item.color }} aria-hidden="true" />
                <span>{indicatorLabel(indicators, item.id)}</span>
                <Icon name="check" size={15} className={indicators[item.id].enabled ? '' : 'is-hidden'} />
              </button>
            ))}
            <button
              type="button"
              className="menu-row"
              onClick={() => {
                onIndicatorSettings()
                setMenu(null)
              }}
            >
              <Icon name="settings" size={16} />
              <span>Indicator settings…</span>
            </button>
          </Popover>
        </div>

        <button type="button" className="topbar-action topbar-wide" title="Alerts" onClick={onAlerts}>
          <Icon name="alert" size={18} />
          Alert
        </button>
        <button
          type="button"
          className="topbar-action topbar-wide"
          title="Bar replay"
          onClick={onReplay}
        >
          <Icon name="replay" size={18} />
          Replay
        </button>

        <span className="topbar-divider topbar-wide" aria-hidden="true" />

        <button type="button" className="icon-button" title="Undo (Ctrl+Z)" onClick={onUndo}>
          <Icon name="undo" size={18} />
        </button>
        <button type="button" className="icon-button" title="Redo (Ctrl+Shift+Z)" onClick={onRedo}>
          <Icon name="redo" size={18} />
        </button>
      </div>

      <div className="topbar-group topbar-right">
        <button
          type="button"
          className="icon-button topbar-mobile"
          title="Drawing tools"
          aria-label="Drawing tools"
          data-drawing-tools
          onClick={onTools}
        >
          <Icon name="trendline" size={19} />
        </button>

        <div className="menu-anchor topbar-wide">
          <button
            type="button"
            className="layout-button"
            ref={layoutTriggerRef}
            data-popover-trigger
            aria-haspopup="dialog"
            aria-expanded={menu === 'layout'}
            title="Chart layout and sync"
            onClick={() => toggle('layout')}
          >
            <Icon name="layout" size={17} />
            <span>
              Main Layout
              <small>Save</small>
            </span>
            <Icon name="chevronDown" size={14} />
          </button>
          <Popover
            open={menu === 'layout'}
            onClose={() => setMenu(null)}
            className="layout-popover"
            label="Chart layout"
          >
            <LayoutMenu
              layout={layout}
              sync={sync}
              savedLayouts={savedLayouts}
              onLayout={onLayout}
              onSync={onSync}
              onSave={onSaveLayout}
              onApplySaved={applySavedLayout}
              onDeleteSaved={onDeleteSavedLayout}
            />
          </Popover>
        </div>

        <button
          type="button"
          className={drawingsHidden ? 'icon-button topbar-wide is-active' : 'icon-button topbar-wide'}
          title={drawingsHidden ? 'Show drawings' : 'Hide drawings'}
          aria-pressed={drawingsHidden}
          onClick={onToggleDrawings}
        >
          <Icon name={drawingsHidden ? 'eyeOff' : 'eye'} size={18} />
        </button>

        <button
          type="button"
          className="icon-button topbar-wide"
          title="Fullscreen"
          onClick={onFullscreen}
        >
          <Icon name="fullscreen" size={18} />
        </button>
        <button
          type="button"
          className="icon-button topbar-wide"
          title="Save chart image"
          onClick={onScreenshot}
        >
          <Icon name="camera" size={18} />
        </button>
        <a
          className="icon-button topbar-wide"
          href="https://github.com/AlybitDev/OpenView#readme"
          target="_blank"
          rel="noreferrer"
          title="OpenView README"
        >
          <Icon name="help" size={18} />
        </a>

        <div className="menu-anchor topbar-mobile">
          <button
            type="button"
            className="icon-button"
            data-popover-trigger
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={menu === 'more'}
            onClick={() => toggle('more')}
          >
            <Icon name="more" size={19} />
          </button>
          <Popover
            open={menu === 'more'}
            onClose={() => setMenu(null)}
            className="menu-list mobile-more"
            label="More actions"
          >
            <p className="menu-heading">Panels</p>
            {(
              [
                ['watchlist', 'Watchlist', 'note'],
                ['alerts', 'Alerts', 'alert'],
                ['objects', 'Object tree', 'layers'],
              ] as const
            ).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                className="menu-row"
                onClick={() => {
                  onPanel(id)
                  setMenu(null)
                }}
              >
                <Icon name={icon} size={17} />
                <span>{label}</span>
              </button>
            ))}

            <p className="menu-heading">Chart style</p>
            {CHART_TYPES.map((type) => (
              <button
                key={type.id}
                type="button"
                className={type.id === chartType ? 'menu-row is-selected' : 'menu-row'}
                aria-pressed={type.id === chartType}
                onClick={() => {
                  onChartType(type.id)
                  setMenu(null)
                }}
              >
                <span>{type.label}</span>
              </button>
            ))}

            <p className="menu-heading">Chart</p>
            {OVERLAY_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="menu-row"
                aria-pressed={indicators[item.id].enabled}
                onClick={() => onToggleIndicator(item.id)}
              >
                <span className="legend-swatch" style={{ background: item.color }} aria-hidden="true" />
                <span>{indicatorLabel(indicators, item.id)}</span>
                <Icon name="check" size={15} className={indicators[item.id].enabled ? '' : 'is-hidden'} />
              </button>
            ))}
            {PANE_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="menu-row"
                aria-pressed={indicators[item.id].enabled}
                onClick={() => onToggleIndicator(item.id)}
              >
                <span className="legend-swatch" style={{ background: item.color }} aria-hidden="true" />
                <span>{indicatorLabel(indicators, item.id)}</span>
                <Icon name="check" size={15} className={indicators[item.id].enabled ? '' : 'is-hidden'} />
              </button>
            ))}
            <button
              type="button"
              className="menu-row"
              onClick={() => {
                onIndicatorSettings()
                setMenu(null)
              }}
            >
              <Icon name="settings" size={16} />
              <span>Indicator settings…</span>
            </button>
            <button
              type="button"
              className="menu-row"
              aria-pressed={drawingsHidden}
              onClick={onToggleDrawings}
            >
              <Icon name={drawingsHidden ? 'eyeOff' : 'eye'} size={17} />
              <span>{drawingsHidden ? 'Show drawings' : 'Hide drawings'}</span>
            </button>
            <button type="button" className="menu-row" onClick={onFullscreen}>
              <Icon name="fullscreen" size={17} />
              <span>Fullscreen</span>
            </button>
            <button
              type="button"
              className="menu-row"
              onClick={() => {
                onReplay()
                setMenu(null)
              }}
            >
              <Icon name="replay" size={17} />
              <span>Replay</span>
            </button>
            <button
              type="button"
              className="menu-row"
              onClick={() => {
                onScreenshot()
                setMenu(null)
              }}
            >
              <Icon name="camera" size={17} />
              <span>Save chart image</span>
            </button>
            <a
              className="menu-row"
              href="https://github.com/AlybitDev/OpenView#readme"
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="help" size={17} />
              <span>Help</span>
            </a>
          </Popover>
        </div>
      </div>
    </header>
  )
}
