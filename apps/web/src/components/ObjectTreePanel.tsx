import type { Candle, Interval } from '@openview/shared'
import { useState } from 'react'
import type { Drawing } from '../chart/drawings'
import { valueAt } from '../chart/indicators'
import type { OverlaySeries } from '../chart/render'
import { chartObjects, type ChartObject } from '../data/chartObjects'
import { describeSymbol } from '../data/symbols'
import {
  formatAdaptive,
  formatCompact,
  formatPercent,
  formatSignedAdaptive,
} from '../lib/format'
import { Icon, type IconName } from './Icon'
import './SidePanel.css'
import './ObjectTreePanel.css'

interface ObjectTreePanelProps {
  width?: number
  symbol: string
  interval: Interval
  exchangeLabel: string
  overlays: readonly OverlaySeries[]
  drawings: readonly Drawing[]
  candle?: Candle
  /** Bar the data window describes: hovered, or the newest. */
  index: number
  /** False while the drawing layer is unmounted (loading or error). */
  canEditDrawings: boolean
  onRemoveDrawing: (id: string) => void
  onClearDrawings: () => void
  onClose: () => void
}

type View = 'objects' | 'data'

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: '2-digit',
})
const TIME_FORMAT = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

/** Object tree and data window, two tabs of the same docked panel. */
export function ObjectTreePanel({
  width,
  symbol,
  interval,
  exchangeLabel,
  overlays,
  drawings,
  candle,
  index,
  canEditDrawings,
  onRemoveDrawing,
  onClearDrawings,
  onClose,
}: ObjectTreePanelProps) {
  const [view, setView] = useState<View>('objects')
  const info = describeSymbol(symbol)
  const objects = chartObjects({
    symbol,
    interval,
    base: info.base,
    exchangeLabel,
    overlays,
    drawings,
  })

  return (
    <aside
      className="side-panel"
      aria-label="Object tree and data window"
      style={width === undefined ? undefined : { flexBasis: width }}
    >
      <div className="panel-head panel-tabs-head">
        <div className="segmented" role="tablist" aria-label="Object tree or data window">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'objects'}
            className={view === 'objects' ? 'is-active' : ''}
            onClick={() => setView('objects')}
          >
            Object tree
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'data'}
            className={view === 'data' ? 'is-active' : ''}
            onClick={() => setView('data')}
          >
            Data window
          </button>
        </div>
        <button
          type="button"
          className="panel-icon panel-close"
          title="Close panel"
          aria-label="Close object tree"
          onClick={onClose}
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      {view === 'objects' ? (
        <>
          <div className="object-toolbar">
            <button type="button" className="panel-icon" aria-disabled="true" title="Add object — not built yet">
              <Icon name="plus" size={17} />
            </button>
            <button type="button" className="panel-icon" aria-disabled="true" title="Copy — not built yet">
              <Icon name="layers" size={16} />
            </button>
            <button
              type="button"
              className="panel-icon"
              title={canEditDrawings ? 'Remove all drawings' : 'Drawings are reloading'}
              disabled={!canEditDrawings}
              onClick={onClearDrawings}
            >
              <Icon name="trash" size={16} />
            </button>
          </div>

          <div className="object-list">
            {objects.map((object) => (
              <div key={object.id} className="object-row">
                <Icon name={objectIcon(object)} size={16} />
                {object.color && (
                  <span className="object-dot" style={{ background: object.color }} aria-hidden="true" />
                )}
                <span className="object-label">{object.label}</span>
                {object.drawingId && (
                  <button
                    type="button"
                    className="object-remove"
                    title={`Delete ${object.label}`}
                    aria-label={`Delete ${object.label}`}
                    disabled={!canEditDrawings}
                    onClick={() => {
                      if (object.drawingId) onRemoveDrawing(object.drawingId)
                    }}
                  >
                    <Icon name="trash" size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="data-window">
          <dl className="data-meta">
            <div>
              <dt>Date</dt>
              <dd>{candle ? DATE_FORMAT.format(candle.time) : '—'}</dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>{candle ? TIME_FORMAT.format(candle.time) : '—'}</dd>
            </div>
          </dl>

          {!candle && <p className="object-empty">No bar under the crosshair.</p>}

          {candle && (
            <>
              <section className="data-group">
                <h3>
                  <Icon name="candle" size={15} />
                  {symbol} · {interval} · {exchangeLabel}
                </h3>
                <DataRow label="Open" value={formatAdaptive(candle.open)} tone={tone(candle)} />
                <DataRow label="High" value={formatAdaptive(candle.high)} tone={tone(candle)} />
                <DataRow label="Low" value={formatAdaptive(candle.low)} tone={tone(candle)} />
                <DataRow label="Close" value={formatAdaptive(candle.close)} tone={tone(candle)} />
                <DataRow label="Change" value={changeLabel(candle)} tone={tone(candle)} />
                <DataRow label="Vol" value={formatCompact(candle.volume)} />
              </section>

              <section className="data-group">
                <h3>
                  <Icon name="indicator" size={15} />
                  Vol · {info.base}
                </h3>
                <DataRow label="Volume" value={formatCompact(candle.volume)} />
              </section>

              {overlays.map((overlay) => {
                const value = valueAt(overlay.values, index)
                return (
                  <section key={overlay.id} className="data-group">
                    <h3>
                      <span className="object-dot" style={{ background: overlay.color }} aria-hidden="true" />
                      {overlay.label}
                    </h3>
                    <DataRow label="Value" value={value === null ? '—' : formatAdaptive(value)} />
                  </section>
                )
              })}
            </>
          )}
        </div>
      )}
    </aside>
  )
}

function DataRow({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'up' | 'down'
}) {
  return (
    <dl className="data-row">
      <dt>{label}</dt>
      <dd className={tone === 'up' ? 'is-up' : tone === 'down' ? 'is-down' : ''}>{value}</dd>
    </dl>
  )
}

function tone(candle: Candle): 'up' | 'down' {
  return candle.close >= candle.open ? 'up' : 'down'
}

function changeLabel(candle: Candle): string {
  const change = candle.close - candle.open
  const percent = candle.open === 0 ? 0 : (change / candle.open) * 100
  return `${formatSignedAdaptive(change)} (${formatPercent(percent)})`
}

function objectIcon(object: ChartObject): IconName {
  if (object.kind === 'series') return 'candle'
  if (object.kind === 'volume' || object.kind === 'indicator') return 'indicator'

  switch (object.drawingKind) {
    case 'horizontal':
    case 'vertical':
      return 'fib'
    case 'horizontal-ray':
      return 'forecast'
    case 'rectangle':
      return 'shapes'
    case 'parallel-channel':
    case 'disjoint-channel':
      return 'channel'
    case 'pitchfork':
    case 'schiff-pitchfork':
      return 'pitchfork'
    case 'flat-top-bottom':
      return 'flatTopBottom'
    case 'regression-trend':
      return 'patterns'
    case 'fibonacci':
    case 'angle':
      return 'fib'
    case 'crossline':
      return 'plus'
    default:
      return 'trendline'
  }
}
