import type { Candle, Interval } from '@openview/shared'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import type { Drawing, MagnetMode } from '../chart/drawings'
import { ema, macd, rsi, sma } from '../chart/indicators'
import { presetCovered, presetCutoff, rangeForPreset, type RangePreset } from '../chart/ranges'
import {
  advanceReplay,
  followWindow,
  REPLAY_SPEEDS,
  replayFrameMs,
  setReplaySpeed,
  startReplay,
  stepReplay,
  type ReplayState,
} from '../chart/replay'
import type { OverlaySeries } from '../chart/render'
import type { StudyPane } from '../chart/studies'
import type { IndicatorSettings } from '../data/indicatorSettings'
import { visibleRange } from '../chart/scales'
import type { Viewport } from '../chart/types'
import { tailViewport } from '../chart/viewport'
import type { StreamStatus } from '../hooks/useCandles'
import { useCandles } from '../hooks/useCandles'
import { formatCountdown } from '../lib/format'
import { ChartLegend } from './ChartLegend'
import { CandlestickChart, type HoverInfo } from './CandlestickChart'
import { DrawingLayer, type Tool } from './DrawingLayer'
import { Icon } from './Icon'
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

const REPLAY_TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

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
  /** Replay freezes the series and hides newer bars; alerts ignore it. */
  replay: boolean
}

export interface RangeCommand {
  paneId: string
  range: Viewport
  preset: RangePreset | null
  nonce: number
}

/** Replay keeps its own window so panning history cannot disturb the live view. */
interface ReplayViewport {
  range: Viewport
  preset: RangePreset | null
  /** Follow the cursor until the user pans or zooms away. */
  follow: boolean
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
  indicators: IndicatorSettings
  exchangeLabel: string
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
  exchangeLabel,
  rangeCommand,
  onActivate,
  onSnapshot,
  onRangeApplied,
  onToolDone,
  onToolCancel,
}: ChartPaneProps) {
  const { candles, loading, loadingHistory, error, stream, loadOlderUntil, cancelHistory, reload } =
    useCandles({
      symbol,
      interval,
      limit: 500,
    })
  const candlesRef = useRef(candles)
  useEffect(() => {
    candlesRef.current = candles
  }, [candles])

  const [storedRange, setStoredRange] = useState<Viewport | null>(null)
  const [preset, setPreset] = useState<RangePreset | null>(null)
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const [drawings, setDrawings] = useState<Drawing[]>([])
  const [priceZoom, setPriceZoom] = useState(1)
  const [replay, setReplay] = useState<ReplayState | null>(null)
  const [replayCandles, setReplayCandles] = useState<Candle[]>([])
  const [replayView, setReplayView] = useState<ReplayViewport | null>(null)

  // An SSE resync reloads the initial window, replacing an expanded series.
  // A viewport or preset that pointed at the old indices would otherwise clamp
  // to an empty range even though candles are present.
  const previousCandleCountRef = useRef(candles.length)
  const rangeGenerationRef = useRef(0)
  const recoveryRef = useRef(false)
  const allRecoveryPendingRef = useRef(false)
  useEffect(() => {
    // Keep the last non-empty window: a symbol or interval switch passes
    // through an empty render before the new series arrives.
    if (candles.length === 0) return
    const previous = previousCandleCountRef.current
    previousCandleCountRef.current = candles.length
    if (previous === 0 || candles.length >= previous) return

    // The resync replaced the series. Put a valid viewport on the shorter
    // window immediately; the coverage effect below restarts paging.
    if (preset === 'All') allRecoveryPendingRef.current = true
    if (preset) {
      const next = rangeForPreset(candles, preset)
      // oxlint-disable-next-line react/set-state-in-effect
      if (next) setStoredRange(next)
    } else {
      // oxlint-disable-next-line react/set-state-in-effect
      setStoredRange(null)
    }
  }, [candles, preset])

  // A selected preset must not sit on a series that cannot cover it. This
  // catches a resync that dropped history, an aborted load, and the first
  // window arriving after either.
  useEffect(() => {
    if (!preset || candles.length === 0 || recoveryRef.current) return
    if (preset === 'All') {
      if (!allRecoveryPendingRef.current) return
    } else if (presetCovered(candles, preset)) {
      return
    }

    const newest = candles[candles.length - 1]
    const cutoff = preset === 'All' ? 0 : newest ? presetCutoff(preset, newest.time) : null
    if (cutoff === null) return

    const immediate = rangeForPreset(candles, preset)
    // oxlint-disable-next-line react/set-state-in-effect
    if (immediate) setStoredRange(immediate)

    const generation = rangeGenerationRef.current + 1
    rangeGenerationRef.current = generation
    recoveryRef.current = true
    if (preset === 'All') allRecoveryPendingRef.current = false
    void loadOlderUntil(cutoff).then((result) => {
      if (rangeGenerationRef.current !== generation) {
        recoveryRef.current = false
        return
      }
      recoveryRef.current = false
      if (result.aborted) {
        // A newer replacement window may still arrive; keep the intent and
        // retry when it does.
        if (preset === 'All') allRecoveryPendingRef.current = true
        // oxlint-disable-next-line react/set-state-in-effect
        setPreset(preset)
        return
      }
      const nextRange = rangeForPreset(result.candles, preset)
      // oxlint-disable-next-line react/set-state-in-effect
      if (nextRange) setStoredRange(nextRange)
      // oxlint-disable-next-line react/set-state-in-effect
      setPreset(preset === 'All' || presetCovered(result.candles, preset) ? preset : null)
    })
  }, [candles, preset, loadOlderUntil])

  // Replay freezes the series at the moment it starts, so live ticks cannot
  // leak past the cursor while the user steps through history.
  const shown = useMemo(
    () => (replay ? replayCandles.slice(0, replay.cursor + 1) : candles),
    [replay, replayCandles, candles],
  )

  const overlays = useMemo<OverlaySeries[]>(() => {
    if (shown.length === 0) return []

    const closes = shown.map((entry) => entry.close)
    const list: OverlaySeries[] = []
    if (indicators.sma.enabled) {
      list.push({
        id: 'sma',
        label: `SMA ${indicators.sma.period}`,
        color: '#58a6ff',
        values: sma(closes, indicators.sma.period),
      })
    }
    if (indicators.ema.enabled) {
      list.push({
        id: 'ema',
        label: `EMA ${indicators.ema.period}`,
        color: '#f0b90b',
        values: ema(closes, indicators.ema.period),
      })
    }
    return list
  }, [shown, indicators])

  const studies = useMemo<StudyPane[]>(() => {
    if (shown.length === 0) return []

    const closes = shown.map((entry) => entry.close)
    const list: StudyPane[] = []
    if (indicators.rsi.enabled) {
      list.push({
        id: 'rsi',
        label: `RSI ${indicators.rsi.period}`,
        color: '#a371f7',
        values: rsi(closes, indicators.rsi.period),
        domain: { min: 0, max: 100 },
        guides: [30, 70],
      })
    }
    if (indicators.macd.enabled) {
      const result = macd(
        closes,
        indicators.macd.fast,
        indicators.macd.slow,
        indicators.macd.signal,
      )
      list.push({
        id: 'macd',
        label: `MACD ${indicators.macd.fast} ${indicators.macd.slow} ${indicators.macd.signal}`,
        color: '#58a6ff',
        signalColor: '#f0b90b',
        values: result.macd,
        signal: result.signal,
        histogram: result.histogram,
      })
    }
    if (indicators.volume.enabled) {
      list.push({
        id: 'volume',
        label: 'Volume',
        color: '#8a91a0',
        values: shown.map((entry) => entry.volume),
        bars: true,
      })
    }
    return list
  }, [shown, indicators])

  const liveViewport = storedRange ?? tailViewport(shown.length, DEFAULT_BARS)
  const replayViewport = replayView
    ? replayView.follow
      ? tailViewport(shown.length, DEFAULT_BARS)
      : replayView.range
    : liveViewport
  const range = visibleRange(shown.length, replay ? replayViewport : liveViewport)
  const last = shown.at(-1)
  const hoveredCandle = hover && shown[hover.index] === hover.candle ? hover.candle : undefined
  const candle = hoveredCandle ?? last
  const index = hoveredCandle && hover ? hover.index : shown.length - 1
  const shownPreset = replay ? replayView?.preset ?? null : preset
  const countdown =
    !replay && last ? formatCountdown(last.time + INTERVAL_MS[interval] - now) : undefined

  const replayPlaying = replay?.playing ?? false
  const replaySpeed = replay?.speed ?? 1

  useEffect(() => {
    if (!replayPlaying) return
    const timer = window.setInterval(() => {
      setReplay((current) => (current ? advanceReplay(current, replayCandles.length) : current))
    }, replayFrameMs(replaySpeed))
    return () => window.clearInterval(timer)
  }, [replayPlaying, replaySpeed, replayCandles.length])

  // Only a cursor move may shift a panned replay window; a pan itself must win.
  const replayCursorRef = useRef<number | null>(null)
  useEffect(() => {
    if (!replay) {
      replayCursorRef.current = null
      return
    }
    const previous = replayCursorRef.current
    replayCursorRef.current = replay.cursor
    if (previous === null || previous === replay.cursor || !replayView || replayView.follow) {
      return
    }
    const total = replay.cursor + 1
    // oxlint-disable-next-line react/set-state-in-effect
    setReplayView((current) =>
      current && !current.follow
        ? { ...current, range: followWindow(current.range, replay.cursor, total) }
        : current,
    )
  }, [replay, replayView])

  function beginReplay() {
    if (candles.length < 2) return
    const start = startReplay(candles.length)
    if (!start) return
    setReplayCandles(candles)
    setReplay(start)
    setReplayView({
      range: tailViewport(start.cursor + 1, DEFAULT_BARS),
      preset: null,
      follow: true,
    })
    setHover(null)
  }

  function stopReplay() {
    setReplay(null)
    setReplayCandles([])
    setReplayView(null)
    setHover(null)
  }

  function stepReplayBy(delta: -1 | 1) {
    setReplay((current) =>
      current ? stepReplay(current, replayCandles.length, delta) : current,
    )
  }

  function toggleReplayPlayback() {
    setReplay((current) => (current ? { ...current, playing: !current.playing } : current))
  }

  function changeReplaySpeed(event: ChangeEvent<HTMLSelectElement>) {
    const next = REPLAY_SPEEDS.find((speed) => String(speed) === event.target.value)
    if (!next) return
    setReplay((current) => (current ? setReplaySpeed(current, next) : current))
  }

  useEffect(() => {
    if (!rangeCommand || rangeCommand.paneId !== paneId) return
    const command = rangeCommand
    const generation = rangeGenerationRef.current + 1
    rangeGenerationRef.current = generation
    cancelHistory()

    if (replay) {
      // oxlint-disable-next-line react/set-state-in-effect
      setReplayView({
        range: command.range,
        preset: command.preset,
        follow: false,
      })
      onRangeApplied(paneId)
      return
    }

    const preset = command.preset
    if (!preset) {
      // A zoom command carries an already-computed viewport.
      setStoredRange(command.range)
      setPreset(null)
      onRangeApplied(paneId)
      return
    }

    let cancelled = false
    let startedLoad = false
    const apply = (series: Candle[]) => {
      const next = rangeForPreset(series, preset) ?? command.range
      setStoredRange(next)
      // A resync can abort the load and leave a short series. Do not keep the
      // preset label on data that cannot cover its span.
      setPreset(presetCovered(series, preset) ? preset : null)
      onRangeApplied(paneId)
    }

    const series = candlesRef.current
    if (preset !== 'All' && presetCovered(series, preset)) {
      apply(series)
      return
    }

    const newest = series[series.length - 1]
    const cutoff = preset === 'All' ? 0 : newest ? presetCutoff(preset, newest.time) : null
    const oldest = series[0]
    if (cutoff === null || !oldest || oldest.time <= cutoff) {
      apply(series)
      return
    }

    // A preset longer than the loaded window fetches older pages before it is
    // applied; without that, 3M and 6M would silently keep the 500-bar tail.
    // All has no cutoff, so it pages until the exchange or the budget stops it.
    startedLoad = true
    void loadOlderUntil(cutoff).then((result) => {
      if (cancelled || rangeGenerationRef.current !== generation) return
      if (result.aborted) {
        // Keep the requested preset so the coverage effect resumes paging
        // when the replacement series arrives.
        if (preset === 'All') allRecoveryPendingRef.current = true
        const fallback = rangeForPreset(series, preset)
        if (fallback) setStoredRange(fallback)
        setPreset(preset)
        onRangeApplied(paneId)
        return
      }
      apply(result.candles)
    })
    return () => {
      cancelled = true
      // A newer command must not inherit the prepend from this load: its
      // viewport was computed against the current candle window.
      if (startedLoad) cancelHistory()
    }
  }, [rangeCommand, paneId, replay, onRangeApplied, loadOlderUntil, cancelHistory])

  const rangeFrom = range.from
  const rangeTo = range.to

  useEffect(() => {
    onSnapshot(paneId, {
      symbol,
      candles: shown,
      candle,
      index,
      range: { from: rangeFrom, to: rangeTo },
      preset: shownPreset,
      drawings,
      overlays,
      lastCandle: last,
      stream,
      replay: replay !== null,
    })
  }, [
    paneId,
    symbol,
    shown,
    candle,
    index,
    rangeFrom,
    rangeTo,
    shownPreset,
    drawings,
    overlays,
    last,
    stream,
    replay,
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
        candles={shown}
        range={range}
        overlays={overlays}
        studies={studies}
        countdown={countdown}
        priceZoom={priceZoom}
        onRangeChange={(next) => {
          // A manual pan or zoom wins over a range preset that is still
          // fetching history. Invalidate its completion, stop the request and
          // clear the command so it cannot overwrite this viewport.
          rangeGenerationRef.current += 1
          recoveryRef.current = false
          allRecoveryPendingRef.current = false
          cancelHistory()
          onRangeApplied(paneId)
          if (replay) {
            setReplayView((current) =>
              current ? { ...current, range: next, preset: null, follow: false } : current,
            )
            return
          }
          setStoredRange(next)
          setPreset(null)
        }}
        onPriceZoomChange={setPriceZoom}
        onHoverChange={setHover}
      />

      {shown.length > 0 && (
        <DrawingLayer
          key={`${paneId}|${symbol}|${interval}`}
          candles={shown}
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

      {shown.length > 0 && (
        <ChartLegend
          symbol={symbol}
          interval={interval}
          candle={candle}
          index={index}
          status={stream}
          overlays={overlays}
          exchangeLabel={exchangeLabel}
          replay={replay !== null}
          compact={compact}
        />
      )}

      {replay && (
        <div className="replay-bar" role="group" aria-label="Bar replay">
          <button
            type="button"
            className="replay-icon"
            aria-label="Previous bar"
            title="Previous bar"
            disabled={replay.cursor <= 0}
            onClick={() => stepReplayBy(-1)}
          >
            <Icon name="stepBack" size={15} />
          </button>
          <button
            type="button"
            className="replay-icon"
            aria-label={replayPlaying ? 'Pause replay' : 'Play replay'}
            title={replayPlaying ? 'Pause' : 'Play'}
            disabled={replay.cursor >= replayCandles.length - 1}
            onClick={toggleReplayPlayback}
          >
            <Icon name={replayPlaying ? 'pause' : 'play'} size={15} />
          </button>
          <button
            type="button"
            className="replay-icon"
            aria-label="Next bar"
            title="Next bar"
            disabled={replay.cursor >= replayCandles.length - 1}
            onClick={() => stepReplayBy(1)}
          >
            <Icon name="stepForward" size={15} />
          </button>
          <span className="replay-position">
            <span className="replay-tag">Replay</span>
            {last ? REPLAY_TIME_FORMAT.format(last.time) : ''}
          </span>
          <select
            className="replay-speed"
            aria-label="Replay speed"
            value={replay.speed}
            onChange={changeReplaySpeed}
          >
            {REPLAY_SPEEDS.map((speed) => (
              <option key={speed} value={speed}>
                {speed}×
              </option>
            ))}
          </select>
          <button
            type="button"
            className="replay-icon"
            aria-label="Exit replay"
            title="Exit replay"
            onClick={stopReplay}
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      )}

      {!replay && active && shown.length > 1 && (
        <button type="button" className="replay-start" onClick={beginReplay}>
          <Icon name="replay" size={14} />
          Replay
        </button>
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

      {loadingHistory && (
        <p className="chart-history" role="status">
          Loading history…
        </p>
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
