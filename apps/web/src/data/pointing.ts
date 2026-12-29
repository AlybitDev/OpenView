/** What the user pointed at on a chart, put into words for the assistant. */
import type { Candle, Interval } from '@openview/shared'
import type { Drawing } from '../chart/drawing/types'

export interface Pointed {
  /** Shown to the user. */
  label: string
  /** Sent to the model with their question. */
  context: string
}

const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

const stamp = (time: number): string => `${new Date(time).toISOString()} (${time})`

/** The bars between two indices, given in either order. */
export function pointedRange(
  symbol: string,
  interval: Interval,
  candles: readonly Candle[],
  a: number,
  b: number,
): Pointed | null {
  const from = Math.max(0, Math.min(a, b))
  const bars = candles.slice(from, Math.max(a, b) + 1)
  const first = bars[0]
  const last = bars.at(-1)
  if (!first || !last) return null
  // A loop: a spread of every bar can exceed the engine's argument limit.
  let { high, low } = first
  for (const bar of bars) {
    high = Math.max(high, bar.high)
    low = Math.min(low, bar.low)
  }
  const change = ((last.close - first.open) / first.open) * 100
  const volume = bars.reduce((total, bar) => total + bar.volume, 0)
  const count = bars.length === 1 ? '1 bar' : `${bars.length} bars`
  return {
    label: `${symbol} ${interval} · ${count} from ${day.format(first.time)}`,
    context:
      `${symbol} ${interval} chart, ${count} from ${stamp(first.time)} to ${stamp(last.time)}. ` +
      `Open ${first.open}, high ${high}, low ${low}, close ${last.close}, change ${change.toFixed(2)}%, volume ${Math.round(volume)}. ` +
      `For the bars themselves call get_candles with end_time ${last.time}.`,
  }
}

export function pointedDrawing(symbol: string, interval: Interval, drawing: Drawing): Pointed {
  const name = drawing.kind.replace(/-/g, ' ')
  const points = drawing.points
    .slice(0, 12)
    .map((point) => `${point.price} at ${stamp(Math.round(point.time))}`)
    .join('; ')
  return {
    label: `${symbol} ${interval} · ${name}${drawing.text ? ` “${drawing.text.slice(0, 30)}”` : ''}`,
    context:
      `the ${name} drawing with id ${drawing.id} on the ${symbol} ${interval} chart` +
      `${drawing.text ? `, labelled "${drawing.text.slice(0, 200)}"` : ''}. Its points: ${points}.`,
  }
}
