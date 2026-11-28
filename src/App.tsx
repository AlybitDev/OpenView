import { useState } from 'react'
import { CandlestickChart, type HoverInfo } from './components/CandlestickChart'
import { generateCandles } from './chart/sampleData'
import { formatCompact, formatPercent, formatPrice } from './lib/format'
import './App.css'

const candles = generateCandles()
const first = candles[0]
const last = candles[candles.length - 1]

export default function App() {
  const [hover, setHover] = useState<HoverInfo | null>(null)
  const active = hover?.candle ?? last
  const isUp = active.close >= active.open
  const barChange = ((active.close - active.open) / active.open) * 100
  const seriesChange = ((last.close - first.close) / first.close) * 100

  return (
    <div className="app">
      <header className="toolbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">OpenView</span>
        </div>

        <div className="symbol">
          <span className="symbol-name">OVX</span>
          <span className="symbol-tag">15m · demo</span>
        </div>

        <div className="quote">
          <span className={`quote-price ${isUp ? 'is-up' : 'is-down'}`}>
            {formatPrice(active.close)}
          </span>
          <span className={`quote-change ${isUp ? 'is-up' : 'is-down'}`}>
            {formatPercent(barChange)}
          </span>
        </div>

        <dl className="stats">
          <div>
            <dt>O</dt>
            <dd>{formatPrice(active.open)}</dd>
          </div>
          <div>
            <dt>H</dt>
            <dd>{formatPrice(active.high)}</dd>
          </div>
          <div>
            <dt>L</dt>
            <dd>{formatPrice(active.low)}</dd>
          </div>
          <div>
            <dt>C</dt>
            <dd>{formatPrice(active.close)}</dd>
          </div>
          <div>
            <dt>V</dt>
            <dd>{formatCompact(active.volume)}</dd>
          </div>
        </dl>

        <div className="period">
          <span className={seriesChange >= 0 ? 'is-up' : 'is-down'}>
            {formatPercent(seriesChange)}
          </span>{' '}
          over {candles.length} bars
        </div>
      </header>

      <main className="chart-area">
        <CandlestickChart candles={candles} onHoverChange={setHover} />
        <p className="watermark">OpenView · sample data</p>
      </main>
    </div>
  )
}
