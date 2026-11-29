import { rangeForPreset, RANGE_PRESETS, type RangePreset } from '../chart/ranges'
import type { Candle, Viewport } from '../chart/types'
import { formatClock, formatTimezoneOffset } from '../lib/format'
import { Icon } from './Icon'
import './ChartFooter.css'

interface ChartFooterProps {
  candles: readonly Candle[]
  preset: RangePreset | null
  now: number
  onRange: (range: Viewport, preset: RangePreset) => void
}

/** Bottom strip: quick ranges on the left, local clock on the right. */
export function ChartFooter({ candles, preset, now, onRange }: ChartFooterProps) {
  const timezone = formatTimezoneOffset(-new Date(now).getTimezoneOffset())

  return (
    <footer className="chart-footer">
      <div className="range-presets" role="group" aria-label="Visible range">
        {RANGE_PRESETS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={preset === option}
            onClick={() => {
              const range = rangeForPreset(candles, option)
              if (range) onRange(range, option)
            }}
          >
            {option}
          </button>
        ))}
        <span className="footer-divider" aria-hidden="true" />
        <span className="footer-hint" title="Change the chart's timezone — not built yet">
          <Icon name="clock" size={15} />
        </span>
      </div>

      <div className="footer-status">
        <span className="footer-clock">
          {formatClock(now)} {timezone}
        </span>
      </div>
    </footer>
  )
}
