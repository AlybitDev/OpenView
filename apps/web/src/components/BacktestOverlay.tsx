import { useEffect, useRef, type ReactElement } from 'react'
import { describeStrategy } from '../chart/backtest'
import type { ChartController } from '../chart/controller'
import { backtestStore, type Backtest } from '../data/backtestRunner'
import { formatPercent } from '../lib/format'
import { Icon } from './Icon'
import './BacktestOverlay.css'

const BUY = '#2962ff'
const SELL = '#e040fb'

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, buy: boolean): void {
  const way = buy ? 1 : -1
  ctx.fillStyle = buy ? BUY : SELL
  ctx.beginPath()
  ctx.moveTo(x, y + way * 3)
  ctx.lineTo(x - 5, y + way * 12)
  ctx.lineTo(x + 5, y + way * 12)
  ctx.fill()
}

/** The trades a test took, marked on the chart with its figures. */
export function BacktestOverlay({ run, controller }: { run: Backtest; controller: ChartController }): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { result, strategy } = run

  useEffect(() => {
    function paint() {
      const element = canvas.current
      const ctx = element?.getContext('2d')
      if (!element || !ctx) return
      const { clientWidth: width, clientHeight: height } = element
      const ratio = window.devicePixelRatio || 1
      if (element.width !== Math.round(width * ratio) || element.height !== Math.round(height * ratio)) {
        element.width = Math.round(width * ratio)
        element.height = Math.round(height * ratio)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const long = strategy.side === 'long'
      const area = controller.priceArea()
      ctx.save()
      ctx.beginPath()
      ctx.rect(area.x, area.y, area.width, area.height)
      ctx.clip()
      for (const trade of result.trades) {
        const from = controller.timeToPixel(trade.entryTime)
        const to = controller.timeToPixel(trade.exitTime)
        // Cost follows what is on screen.
        // The entry may be older than the loaded bars while the exit is not.
        if (to === null || to < -20 || (from ?? to) > width + 20) continue
        const start = from === null ? null : controller.priceToPixel(trade.entry)
        const end = controller.priceToPixel(trade.exit)
        if (from !== null && start !== null && end !== null) {
          ctx.strokeStyle = trade.percent > 0 ? '#26a69a' : '#ef5350'
          ctx.setLineDash([4, 3])
          ctx.beginPath()
          ctx.moveTo(from, start)
          ctx.lineTo(to, end)
          ctx.stroke()
          ctx.setLineDash([])
        }
        if (from !== null && start !== null) arrow(ctx, from, start, long)
        if (end !== null) arrow(ctx, to, end, !long)
      }
      ctx.restore()
    }
    paint()
    return controller.onPaint(paint)
  }, [controller, result, strategy])

  const tone = (value: number) => (value > 0 ? 'is-up' : value < 0 ? 'is-down' : '')

  return (
    <>
      <canvas ref={canvas} className="backtest-marks" aria-hidden="true" />
      <section className="backtest-card" aria-label="Backtest result">
        <header>
          <strong>Backtest</strong>
          <button type="button" aria-label="Clear backtest" title="Clear" onClick={() => backtestStore.set(null)}>
            <Icon name="close" size={12} />
          </button>
        </header>
        {describeStrategy(strategy).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <dl>
          <dt>Return</dt>
          <dd className={tone(result.totalPercent)}>{formatPercent(result.totalPercent)}</dd>
          <dt>Buy and hold</dt>
          <dd className={tone(result.holdPercent)}>{formatPercent(result.holdPercent)}</dd>
          <dt>Trades</dt>
          <dd>{result.trades.length}</dd>
          <dt>Won</dt>
          <dd>{Math.round(result.winRate)}%</dd>
          <dt>Worst fall</dt>
          <dd>{result.maxDrawdown.toFixed(1)}%</dd>
        </dl>
        <p className="backtest-note">{result.bars} bars · 0.1% commission a side · past results promise nothing</p>
      </section>
    </>
  )
}
