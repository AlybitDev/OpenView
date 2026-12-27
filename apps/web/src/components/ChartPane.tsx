import type { Candle, Interval } from '@openview/shared'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import type { ChartController, MagnetMode, Tool } from '../chart/controller'
import type { Drawing } from '../chart/drawing/types'
import type { ReplayCommand } from '../data/agentWorkspace'
import { atr, bollinger, ema, macd, rsi, sma, stochastic, vwap } from '../chart/indicators'
import type { ChartType } from '../chart/chartTypes'
import { presetCovered, presetCutoff, presetLost, showPreset, type RangePreset } from '../chart/ranges'
import {
  advanceReplay,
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
import type { StreamStatus } from '../hooks/useCandles'
import { useCandles } from '../hooks/useCandles'
import { formatCountdown } from '../lib/format'
import { ChartLegend } from './ChartLegend'
import { ChartSurface } from './ChartSurface'
import { DrawingToolbar } from './DrawingToolbar'
import { Icon } from './Icon'
import './ChartPane.css'

/** Older bars fetched when the user scrolls to the start of the series. */
const HISTORY_STEP_BARS = 1000

const INTERVAL_MS: Record<Interval, number> = {
  '1m': 60_000,
  '3m': 3 * 60_000,
  '5m': 5 * 60_000,
  '15m': 15 * 60_000,
  '30m': 30 * 60_000,
  '1h': 60 * 60_000,
  '2h': 2 * 60 * 60_000,
  '4h': 4 * 60 * 60_000,
  '1d': 24 * 60 * 60_000,
  '1w': 7 * 24 * 60 * 60_000,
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
  preset: RangePreset | null
  overlays: OverlaySeries[]
  lastCandle?: Candle
  stream: StreamStatus
  /** Replay freezes the series and hides newer bars; alerts ignore it. */
  replay: boolean
}

export interface RangeCommand {
  paneId: string
  preset: RangePreset
  nonce: number
  /** Aborted at once when the request is given up, ahead of any re-render. */
  withdrawal: AbortController
}

interface ChartPaneProps {
  paneId: string
  symbol: string
  interval: Interval
  active: boolean
  compact: boolean
  span?: number
  now: number
  chartType: ChartType
  /** The latest replay request for this pane, from the top bar or the assistant. */
  replayCommand?: ReplayCommand
  tool: Tool
  magnet: MagnetMode
  hidden: boolean
  locked: boolean
  indicators: IndicatorSettings
  exchangeLabel: string
  rangeCommand?: RangeCommand | null
  onActivate: (paneId: string) => void
  onSnapshot: (paneId: string, snapshot: PaneSnapshot) => void
  /** `applied` is false when the user moved the chart before it could be. */
  onRangeApplied: (paneId: string, nonce: number, applied: boolean) => void
  onReplayChange: (paneId: string, replaying: boolean) => void
  onController: (paneId: string, controller: ChartController | null) => void
  onToolDone: () => void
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
  chartType,
  replayCommand,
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
  onReplayChange,
  onController,
  onToolDone,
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

  const [preset, setPreset] = useState<RangePreset | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [selection, setSelection] = useState<Drawing | null>(null)
  const [controller, setController] = useState<ChartController | null>(null)
  const [replay, setReplay] = useState<ReplayState | null>(null)
  const [replayCandles, setReplayCandles] = useState<Candle[]>([])

  const attach = useCallback(
    (next: ChartController | null) => {
      setController(next)
      onController(paneId, next)
    },
    [paneId, onController],
  )

  /** The view to return to when replay ends. */
  const liveViewRef = useRef<ChartController['currentView'] | null>(null)
  // A reconnect reloads a shorter series; stop claiming a range it cannot show.
  if (preset && presetLost(candles, preset, loadingHistory)) setPreset(null)

  /** Bumped by anything that should win over a range still loading. */
  const generationRef = useRef(0)
  const pagingRef = useRef(false)
  /** The range command still loading its history. */
  const pendingRangeRef = useRef<number | null>(null)

  function loadMore() {
    const oldest = candlesRef.current[0]
    if (!oldest || pagingRef.current || replay) return
    pagingRef.current = true
    void loadOlderUntil(oldest.time - HISTORY_STEP_BARS * INTERVAL_MS[interval]).finally(() => {
      pagingRef.current = false
    })
  }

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
    if (indicators.bb.enabled) {
      const bands = bollinger(closes, indicators.bb.period)
      for (const [id, name, values] of [
        ['bb-upper', 'BB upper', bands.upper],
        ['bb-middle', `BB ${indicators.bb.period}`, bands.middle],
        ['bb-lower', 'BB lower', bands.lower],
      ] as const) {
        list.push({ id, label: name, color: '#45b7a8', values })
      }
    }
    if (indicators.vwap.enabled) {
      list.push({ id: 'vwap', label: 'VWAP', color: '#f06595', values: vwap(shown) })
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
    if (indicators.stoch.enabled) {
      const result = stochastic(shown, indicators.stoch.period)
      list.push({
        id: 'stoch',
        label: `Stoch ${indicators.stoch.period}`,
        color: '#2962ff',
        signalColor: '#f2a65a',
        values: result.k,
        signal: result.d,
        domain: { min: 0, max: 100 },
        guides: [20, 80],
      })
    }
    if (indicators.atr.enabled) {
      list.push({ id: 'atr', label: `ATR ${indicators.atr.period}`, color: '#ef6f6c', values: atr(shown, indicators.atr.period) })
    }
    if (indicators.volume.enabled) {
      list.push({
        id: 'volume',
        label: 'Volume',
        color: '#787b86',
        values: shown.map((entry) => entry.volume),
        bars: true,
      })
    }
    return list
  }, [shown, indicators])

  const last = shown.at(-1)
  const hoveredCandle = hover === null ? undefined : shown[hover]
  const candle = hoveredCandle ?? last
  const index = hoveredCandle && hover !== null ? hover : shown.length - 1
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

  function beginReplay() {
    if (candles.length < 2) return
    const start = startReplay(candles.length)
    if (!start) return
    setReplayCandles(candles)
    setReplay(start)
    setPreset(null)
    setHover(null)
    liveViewRef.current = controller?.currentView ?? null
    controller?.reset()
  }

  function stopReplay() {
    setReplay(null)
    setReplayCandles([])
    setHover(null)
    if (liveViewRef.current) controller?.restoreView(liveViewRef.current)
  }

  // Replay is asked for from outside the pane: the top bar or the assistant.
  const handledReplayRef = useRef(replayCommand?.nonce)
  // Runs after every render and acts once per request, so it cannot loop.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!replayCommand || handledReplayRef.current === replayCommand.nonce) return
    const { action, speed } = replayCommand
    if (action === 'stop' || (action === 'toggle' && replay)) {
      handledReplayRef.current = replayCommand.nonce
      // oxlint-disable-next-line react/set-state-in-effect
      if (replay) stopReplay()
      return
    }
    // Asked before the candles arrived: stay pending until replay can start.
    if (!replay && candles.length < 2) return
    handledReplayRef.current = replayCommand.nonce
    // oxlint-disable-next-line react/set-state-in-effect
    if (!replay) beginReplay()
    // Live candles can be empty during a resync; a running replay has its own.
    const length = replay ? replayCandles.length : candles.length
    // oxlint-disable-next-line react/set-state-in-effect
    setReplay((current) => {
      if (!current) return current
      const timed = speed ? setReplaySpeed(current, speed) : current
      if (action === 'play') return { ...timed, playing: true }
      if (action === 'pause') return { ...timed, playing: false }
      if (action === 'forward') return stepReplay(timed, length, 1)
      if (action === 'back') return stepReplay(timed, length, -1)
      return timed
    })
  })

  const replaying = replay !== null
  useEffect(() => {
    if (!replaying) return
    onReplayChange(paneId, true)
    return () => onReplayChange(paneId, false)
  }, [replaying, paneId, onReplayChange])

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

  // A range can change the interval, so it waits for that series to arrive.
  const ready = candles.length > 0
  useEffect(() => {
    if (!rangeCommand) {
      // A withdrawn command must not move the chart when its history arrives.
      if (pendingRangeRef.current !== null) {
        pendingRangeRef.current = null
        generationRef.current += 1
        cancelHistory()
      }
      return
    }
    if (!controller || !ready) return
    const { preset: wanted, nonce, withdrawal } = rangeCommand
    const generation = (generationRef.current += 1)
    cancelHistory()
    pendingRangeRef.current = nonce

    const apply = (series: readonly Candle[]) => {
      if (!showPreset(controller, series, wanted, withdrawal.signal)) return
      // A short series must not claim a span it cannot show.
      setPreset(presetCovered(series, wanted) ? wanted : null)
      pendingRangeRef.current = null
      onRangeApplied(paneId, nonce, true)
    }

    const series = replay ? replayCandles.slice(0, replay.cursor + 1) : candlesRef.current
    const newest = series.at(-1)
    const cutoff = wanted === 'All' || !newest ? 0 : (presetCutoff(wanted, newest.time) ?? 0)
    if (replay || (wanted !== 'All' && presetCovered(series, wanted))) {
      apply(series)
      return
    }
    void loadOlderUntil(cutoff).then((result) => {
      if (generationRef.current === generation) apply(result.candles)
    })
    // Replay state is read once, when the command arrives.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [rangeCommand, controller, ready, paneId, onRangeApplied, loadOlderUntil, cancelHistory])

  useEffect(() => {
    onSnapshot(paneId, {
      symbol,
      candles: shown,
      candle,
      index,
      preset,
      overlays,
      lastCandle: last,
      stream,
      replay: replay !== null,
    })
  }, [paneId, symbol, shown, candle, index, preset, overlays, last, stream, replay, onSnapshot])

  return (
    <section
      className={`chart-pane${active ? ' is-active' : ''}${compact ? ' is-compact' : ''}`}
      aria-label={`${symbol} ${interval} chart`}
      tabIndex={0}
      style={span === undefined ? undefined : { gridColumn: `span ${span}` }}
      onPointerDownCapture={() => onActivate(paneId)}
      onFocus={() => onActivate(paneId)}
    >
      <ChartSurface
        symbol={symbol}
        candles={shown}
        overlays={overlays}
        studies={studies}
        countdown={countdown}
        chartType={chartType}
        tool={tool}
        magnet={magnet}
        hidden={hidden}
        locked={locked}
        onController={attach}
        events={{
          onHover: setHover,
          onSelect: setSelection,
          onToolDone,
          onUserView: () => {
            // A manual pan or zoom wins over a preset still fetching history.
            generationRef.current += 1
            setPreset(null)
            if (pendingRangeRef.current !== null) {
              onRangeApplied(paneId, pendingRangeRef.current, false)
              pendingRangeRef.current = null
            }
          },
          onNeedHistory: loadMore,
        }}
      />

      {selection && controller && !hidden && !locked && (
        <DrawingToolbar drawing={selection} controller={controller} />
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
