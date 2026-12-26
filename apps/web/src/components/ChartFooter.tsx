import { RANGE_PRESETS, type RangePreset } from '../chart/ranges'
import type { Candle } from '../chart/types'
import { formatClock, formatTimezoneOffset } from '../lib/format'
import './ChartFooter.css'

interface ChartFooterProps {
  candles: readonly Candle[]
  preset: RangePreset | null
  now: number
  onRange: (preset: RangePreset) => void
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
            disabled={candles.length === 0}
            onClick={() => onRange(option)}
          >
            {option}
          </button>
        ))}
      </div>

      <div className="footer-status">
        <span className="footer-clock">
          {formatClock(now)} {timezone}
        </span>
      </div>
    </footer>
  )
}
