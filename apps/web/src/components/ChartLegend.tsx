import type { Candle, Interval } from '@openview/shared'
import { usePaperPrices } from '../hooks/usePaperTrading'
import { legendRows } from '../chart/indicatorCatalog'
import { valueAt } from '../chart/indicators'
import type { OverlaySeries } from '../chart/render'
import { describeSymbol } from '../data/symbols'
import type { StreamStatus } from '../hooks/useCandles'
import { formatAdaptive, formatCompact, formatPercent, formatPrice, formatSignedPrice } from '../lib/format'
import { CoinLogo } from './CoinLogo'
import './ChartLegend.css'

interface ChartLegendProps {
  symbol: string
  interval: Interval
  candle?: Candle
  /** Bar the header describes: the hovered one, or the newest. */
  index: number
  status: StreamStatus
  overlays: readonly OverlaySeries[]
  /** Exchange label shown in the source badge. */
  exchangeLabel: string
  /** Replaying history: the series is frozen and the live badge would lie. */
  replay?: boolean
  /** Opens the order panel; absent where trading is not offered. */
  onTrade?: (side: 'buy' | 'sell') => void
  /** Small panes hide the verbose readouts. */
  compact?: boolean
}

const STATUS_LABEL: Record<StreamStatus, string> = {
  live: 'Live',
  connecting: 'Connecting',
  offline: 'Offline',
}

/** Short interval used in the symbol title, matching charting convention. */
function intervalShort(interval: Interval): string {
  const table: Record<Interval, string> = {
    '1m': '1',
    '3m': '3',
    '5m': '5',
    '15m': '15',
    '30m': '30',
    '1h': '60',
    '2h': '120',
    '4h': '240',
    '1d': '1D',
    '1w': '1W',
  }
  return table[interval]
}

/** Symbol header, OHLC readout and indicator values over the top-left plot area. */
export function ChartLegend({
  symbol,
  interval,
  candle,
  index,
  status,
  overlays,
  exchangeLabel,
  onTrade,
  replay = false,
  compact = false,
}: ChartLegendProps) {
  const info = describeSymbol(symbol)
  const price = usePaperPrices()[info.symbol]
  const change = candle ? candle.close - candle.open : 0
  const changePercent = candle && candle.open !== 0 ? (change / candle.open) * 100 : 0
  const tone = change >= 0 ? 'is-up' : 'is-down'

  return (
    <div className={compact ? 'chart-legend is-compact' : 'chart-legend'}>
      <div className="legend-main">
        <div className="legend-identity">
          <CoinLogo symbol={info.symbol} className="legend-coin" />
          <span className="legend-title">{info.title}</span>
          <span className="legend-sep" aria-hidden="true">
            ·
          </span>
          <span className="legend-meta">{intervalShort(interval)}</span>
          <span className="legend-sep" aria-hidden="true">
            ·
          </span>
          <span className="legend-meta">{info.market}</span>
        </div>

        <div className="legend-badges">
          {replay ? (
            <span className="source-badge is-replay" role="status" title="Bar replay is active">
              Replay
            </span>
          ) : (
            <span
              className={`status-badge is-${status}`}
              role="status"
              title={`Live stream ${STATUS_LABEL[status]}`}
            >
              <i aria-hidden="true" />
              {STATUS_LABEL[status]}
            </span>
          )}
          <span className="source-badge">{exchangeLabel}</span>
        </div>

        {candle && (
          <div className={`legend-ohlc ${tone}`}>
            <span>
              <b>O</b>
              {formatPrice(candle.open)}
            </span>
            <span>
              <b>H</b>
              {formatPrice(candle.high)}
            </span>
            <span>
              <b>L</b>
              {formatPrice(candle.low)}
            </span>
            <span>
              <b>C</b>
              {formatPrice(candle.close)}
            </span>
            <span className="legend-change">
              {formatSignedPrice(change)} ({formatPercent(changePercent)})
            </span>
          </div>
        )}
      </div>

      {candle && (
        <div className="legend-volume">
          Vol · {info.base} {formatCompact(candle.volume)}
        </div>
      )}

      {onTrade && candle && (
        <div className="quick-trade" role="group" aria-label="Paper trade">
          {(['sell', 'buy'] as const).map((side) => (
            <button key={side} type="button" className={`is-${side}`} onClick={() => onTrade(side)}>
              <b>{price === undefined ? '—' : formatAdaptive(price)}</b>
              {side}
            </button>
          ))}
        </div>
      )}

      {overlays.length > 0 && (
        <ul className="legend-indicators">
          {legendRows(overlays).map((row) => (
            <li key={row.id}>
              <span className="legend-swatch" style={{ background: row.lines[0]?.color }} aria-hidden="true" />
              <span style={{ color: row.lines[0]?.color }}>{row.label}</span>
              {row.lines.map((line) => {
                const value = valueAt(line.values, index)
                return (
                  value !== null && (
                    <span
                      key={line.id}
                      className="legend-value"
                      title={line.label}
                      style={row.lines.length > 1 ? { color: line.color } : undefined}
                    >
                      {formatPrice(value)}
                    </span>
                  )
                )
              })}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
