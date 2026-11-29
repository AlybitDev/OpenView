import { INTERVALS, type Interval } from '@openview/shared'
import type { LayoutCount, LayoutSync, LayoutSyncKey } from '../chart/layouts'
import { useState, type FormEvent } from 'react'
import { describeSymbol } from '../data/symbols'
import { intervalName } from '../lib/format'
import { Icon } from './Icon'
import { LayoutMenu } from './LayoutMenu'
import { Popover } from './Popover'
import './TopBar.css'

export type IndicatorId = 'sma' | 'ema'

interface TopBarProps {
  symbol: string
  interval: Interval
  indicators: Record<IndicatorId, boolean>
  drawingsHidden: boolean
  onSymbol: (symbol: string) => void
  onInterval: (interval: Interval) => void
  onToggleIndicator: (id: IndicatorId) => void
  onUndo: () => void
  onRedo: () => void
  onFullscreen: () => void
  onToggleDrawings: () => void
  onAlerts: () => void
  layout: LayoutCount
  sync: LayoutSync
  onLayout: (count: LayoutCount) => void
  onSync: (key: LayoutSyncKey) => void
}

type OpenMenu = 'symbol' | 'interval' | 'style' | 'indicators' | 'layout' | null

const CHART_STYLES = [
  'Candles',
  'Hollow candles',
  'Volume candles',
  'Line',
  'Line with markers',
  'Step line',
  'Area',
  'HLC area',
  'Baseline',
  'Columns',
  'High-low',
  'Heikin Ashi',
  'Renko',
  'Line break',
  'Kagi',
  'Point & figure',
] as const

/** Top chrome: symbol, interval, chart style, indicators and workspace actions. */
export function TopBar({
  symbol,
  interval,
  indicators,
  drawingsHidden,
  onSymbol,
  onInterval,
  onToggleIndicator,
  onUndo,
  onRedo,
  onFullscreen,
  onToggleDrawings,
  onAlerts,
  layout,
  sync,
  onLayout,
  onSync,
}: TopBarProps) {
  const [menu, setMenu] = useState<OpenMenu>(null)
  const [draft, setDraft] = useState(symbol)

  const info = describeSymbol(symbol)

  function toggle(next: OpenMenu) {
    // Re-seed the field from the live symbol each time the popover opens.
    if (next === 'symbol') setDraft(symbol)
    setMenu((current) => (current === next ? null : next))
  }

  function handleSymbolSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = draft.trim().toUpperCase()
    if (next) onSymbol(next)
    setMenu(null)
  }

  return (
    <header className="topbar">
      <div className="topbar-group">
        <span className="brand-mark" aria-hidden="true" />

        <div className="menu-anchor">
          <button
            type="button"
            className="symbol-button"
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
              <label htmlFor="symbol-input">Symbol</label>
              <div className="symbol-popover-row">
                <input
                  id="symbol-input"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  maxLength={24}
                  autoFocus
                />
                <button type="submit">Load</button>
              </div>
              <p className="popover-hint">Binance spot pair, e.g. BTCUSDT or ETHUSDT.</p>
            </form>
          </Popover>
        </div>

        <button
          type="button"
          className="icon-button"
          title="Compare symbols — not built yet"
          aria-disabled="true"
        >
          <Icon name="plus" size={18} />
        </button>

        <span className="topbar-divider" aria-hidden="true" />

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
            <p className="popover-hint">Custom tick and second intervals are on the roadmap.</p>
          </Popover>
        </div>

        <div className="menu-anchor">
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
            {CHART_STYLES.map((style) => (
              <div
                key={style}
                className={style === 'Candles' ? 'menu-row is-selected' : 'menu-row'}
                aria-disabled={style !== 'Candles'}
                title={style === 'Candles' ? undefined : 'Not built yet'}
              >
                <Icon name={style === 'Candles' ? 'candle' : 'layout'} size={17} />
                <span>{style}</span>
                {style === 'Candles' && <Icon name="check" size={15} />}
              </div>
            ))}
          </Popover>
        </div>

        <span className="topbar-divider" aria-hidden="true" />

        <div className="menu-anchor">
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
            <button
              type="button"
              className="menu-row"
              aria-pressed={indicators.sma}
              onClick={() => onToggleIndicator('sma')}
            >
              <span className="legend-swatch" style={{ background: '#58a6ff' }} aria-hidden="true" />
              <span>SMA 20</span>
              <Icon name="check" size={15} className={indicators.sma ? '' : 'is-hidden'} />
            </button>
            <button
              type="button"
              className="menu-row"
              aria-pressed={indicators.ema}
              onClick={() => onToggleIndicator('ema')}
            >
              <span className="legend-swatch" style={{ background: '#f0b90b' }} aria-hidden="true" />
              <span>EMA 50</span>
              <Icon name="check" size={15} className={indicators.ema ? '' : 'is-hidden'} />
            </button>
            <p className="popover-hint">RSI, MACD and volume panes are next.</p>
          </Popover>
        </div>

        <button type="button" className="topbar-action" title="Alerts" onClick={onAlerts}>
          <Icon name="alert" size={18} />
          Alert
        </button>
        <button type="button" className="topbar-action" aria-disabled="true" title="Not built yet">
          <Icon name="replay" size={18} />
          Replay
        </button>

        <span className="topbar-divider" aria-hidden="true" />

        <button type="button" className="icon-button" title="Undo (Ctrl+Z)" onClick={onUndo}>
          <Icon name="undo" size={18} />
        </button>
        <button type="button" className="icon-button" title="Redo (Ctrl+Shift+Z)" onClick={onRedo}>
          <Icon name="redo" size={18} />
        </button>
      </div>

      <div className="topbar-group topbar-right">
        <div className="menu-anchor">
          <button
            type="button"
            className="layout-button"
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
            <LayoutMenu layout={layout} sync={sync} onLayout={onLayout} onSync={onSync} />
          </Popover>
        </div>

        <button
          type="button"
          className={drawingsHidden ? 'icon-button is-active' : 'icon-button'}
          title={drawingsHidden ? 'Show drawings' : 'Hide drawings'}
          aria-pressed={drawingsHidden}
          onClick={onToggleDrawings}
        >
          <Icon name={drawingsHidden ? 'eyeOff' : 'eye'} size={18} />
        </button>

        <button type="button" className="icon-button" aria-disabled="true" title="Not built yet">
          <Icon name="settings" size={18} />
        </button>
        <button type="button" className="icon-button" title="Fullscreen" onClick={onFullscreen}>
          <Icon name="fullscreen" size={18} />
        </button>
        <button
          type="button"
          className="icon-button"
          aria-disabled="true"
          title="Screenshot export — not built yet"
        >
          <Icon name="camera" size={18} />
        </button>
        <a
          className="icon-button"
          href="https://github.com/AlybitDev/OpenView#readme"
          target="_blank"
          rel="noreferrer"
          title="OpenView README"
        >
          <Icon name="help" size={18} />
        </a>

        <button type="button" className="trade-button" aria-disabled="true" title="Not built yet">
          Trade
        </button>
      </div>
    </header>
  )
}
