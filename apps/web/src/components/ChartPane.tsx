import type { Candle, Interval } from '@openview/shared'
import { useEffect, useMemo, useState } from 'react'
import type { Drawing, MagnetMode } from '../chart/drawings'
import { ema, macd, rsi, sma } from '../chart/indicators'
import type { RangePreset } from '../chart/ranges'
import type { OverlaySeries } from '../chart/render'
import type { StudyPane } from '../chart/studies'
import { visibleRange } from '../chart/scales'
import type { Viewport } from '../chart/types'
import { tailViewport } from '../chart/viewport'
import type { StreamStatus } from '../hooks/useCandles'
import { useCandles } from '../hooks/useCandles'
import { formatCountdown } from '../lib/format'
import { ChartLegend } from './ChartLegend'
import { CandlestickChart, type HoverInfo } from './CandlestickChart'
import { DrawingLayer, type Tool } from './DrawingLayer'
import './ChartPane.css'

const DEFAULT_BARS = 200

const INTERVAL_MS: Record<Interval, number> = {
  '1m': 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '1h': 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
}

/** What the active pane reports to the app for the footer, panels and alerts. */
export interface PaneSnapshot {
  symbol: string
  candles: Candle[]
  candle?: Candle
  index: number
  range: Viewport
  preset: RangePreset | null
  drawings: Drawing[]
  overlays: OverlaySeries[]
  lastCandle?: Candle
  stream: StreamStatus
}

export interface RangeCommand {
  paneId: string
  range: Viewport
  preset: RangePreset | null
  nonce: number
}

interface ChartPaneProps {
  paneId: string
  symbol: string
  interval: Interval
  active: boolean
  compact: boolean
  span?: number
  now: number
  tool: Tool
  magnet: MagnetMode
  hidden: boolean
  locked: boolean
  indicators: { sma: boolean; ema: boolean; rsi: boolean; macd: boolean; volume: boolean }
  rangeCommand?: RangeCommand | null
  onActivate: (paneId: string) => void
  onSnapshot: (paneId: string, snapshot: PaneSnapshot) => void
  onRangeApplied: (paneId: string) => void
  onToolDone: () => void
  onToolCancel: () => void
}

/**
 * One chart in the grid. Owns its candles, viewport, hover and drawings; the
 * app only sees a snapshot, so pane-local state cannot leak between charts.
 */
export function ChartPane({
  paneId,
  symbol,
  interval,
  active,
  compact,
  span,
  now,
  tool,
  magnet,
  hidden,
  locked,
  indicators,
  rangeCommand,
  onActivate,
  onSnapshot,
  onRangeApplied,
  onToolDone,
  onToolCancel,
}: ChartPaneProps) {
  const { candles, loading, error, stream, reload } = useCandles({
    symbol,
    interval,
    limit: 500,
  })
  const [storedRange, setStoredRange] = useState<Viewport | null>(null)
  const [preset, setPreset] = useState<RangePreset | null>(null)
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const [priceZoom, setPriceZoom] = useState(1)

  const overlays = useMemo<OverlaySeries[]>(() => {
    if (candles.length === 0) return []

    const closes = candles.map((entry) => entry.close)
    const list: OverlaySeries[] = []
    if (indicators.sma) {
      list.push({ id: 'sma20', label: 'SMA 20', color: '#58a6ff', values: sma(closes, 20) })
    }
    if (indicators.ema) {
      list.push({ id: 'ema50', label: 'EMA 50', color: '#f0b90b', values: ema(closes, 50) })
    }
    return list
  }, [candles, indicators])

  const studies = useMemo<StudyPane[]>(() => {
    if (candles.length === 0) return []

    const closes = candles.map((entry) => entry.close)
    const list: StudyPane[] = []
    if (indicators.rsi) {
      list.push({
        id: 'rsi',
        label: 'RSI 14',
        color: '#a371f7',
        values: rsi(closes, 14),
        domain: { min: 0, max: 100 },
        guides: [30, 70],
      })
    }
    if (indicators.macd) {
      const result = macd(closes)
      list.push({
        id: 'macd',
        label: 'MACD 12 26 9',
        color: '#58a6ff',
        signalColor: '#f0b90b',
        values: result.macd,
        signal: result.signal,
        histogram: result.histogram,
      })
    }
    if (indicators.volume) {
      list.push({
        id: 'volume',
        label: 'Volume',
        color: '#8a91a0',
        values: candles.map((entry) => entry.volume),
        bars: true,
      })
    }
    return list
  }, [candles, indicators])

  const range = visibleRange(
    candles.length,
    storedRange ?? tailViewport(candles.length, DEFAULT_BARS),
  )
  const last = candles.at(-1)
  const hoveredCandle = hover && candles[hover.index] === hover.candle ? hover.candle : undefined
  const candle = hoveredCandle ?? last
  const index = hoveredCandle && hover ? hover.index : candles.length - 1
  const countdown = last ? formatCountdown(last.time + INTERVAL_MS[interval] - now) : undefined

  useEffect(() => {
    if (!rangeCommand || rangeCommand.paneId !== paneId) return
    // oxlint-disable-next-line react/set-state-in-effect
    setStoredRange(rangeCommand.range)
    // oxlint-disable-next-line react/set-state-in-effect
    setPreset(rangeCommand.preset)
    onRangeApplied(paneId)
  }, [rangeCommand, paneId, onRangeApplied])

  const rangeFrom = range.from
  const rangeTo = range.to

  useEffect(() => {
    onSnapshot(paneId, {
      symbol,
      candles,
      candle,
      index,
      range: { from: rangeFrom, to: rangeTo },
      preset,
      drawings,
      overlays,
      lastCandle: last,
      stream,
    })
  }, [
    paneId,
    symbol,
    candles,
    candle,
    index,
    rangeFrom,
    rangeTo,
    preset,
    drawings,
    overlays,
    last,
    stream,
    onSnapshot,
  ])

  return (
    <section
      className={`chart-pane${active ? ' is-active' : ''}${compact ? ' is-compact' : ''}`}
      aria-label={`${symbol} ${interval} chart`}
      tabIndex={0}
      style={span === undefined ? undefined : { gridColumn: `span ${span}` }}
      onPointerDownCapture={() => onActivate(paneId)}
      onFocus={() => onActivate(paneId)}
    >
      <CandlestickChart
        candles={candles}
        range={range}
        overlays={overlays}
        studies={studies}
        countdown={countdown}
        priceZoom={priceZoom}
        onRangeChange={(next) => {
          setStoredRange(next)
          setPreset(null)
        }}
        onPriceZoomChange={setPriceZoom}
        onHoverChange={setHover}
      />

      {candles.length > 0 && (
        <DrawingLayer
          key={`${paneId}|${symbol}|${interval}`}
          candles={candles}
          range={range}
          tool={tool}
          paneId={paneId}
          seriesKey={`${symbol}|${interval}`}
          magnet={magnet}
          priceZoom={priceZoom}
          studyCount={studies.length}
          hidden={hidden}
          locked={locked}
          onDrawingsChange={setDrawings}
          onToolDone={onToolDone}
          onToolCancel={onToolCancel}
        />
      )}

      {candles.length > 0 && (
        <ChartLegend
          symbol={symbol}
          interval={interval}
          candle={candle}
          index={index}
          status={stream}
          overlays={overlays}
          compact={compact}
        />
      )}

      {!loading && error && (
        <div className="chart-message" role="alert">
          <p className="chart-message-title">
            {symbol} · {interval}
          </p>
          <p>{error}</p>
          <button type="button" onClick={reload}>
            Retry
          </button>
        </div>
      )}

      {loading && candles.length === 0 && (
        <p className="chart-message chart-message-title">
          Loading {symbol} · {interval}…
        </p>
      )}

      {!loading && !error && candles.length === 0 && (
        <p className="chart-message chart-message-title">
          No candles for {symbol} · {interval}
        </p>
      )}

      <div className="chart-watermark" aria-hidden="true">
        <span className="brand-mark" />
        <span>OpenView</span>
      </div>
    </section>
  )
}
