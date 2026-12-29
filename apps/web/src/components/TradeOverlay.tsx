import { useEffect, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react'
import type { ChartController } from '../chart/controller'
import { formatAdaptive, formatSignedPrice } from '../lib/format'
import { liveDesk, type Desk } from '../trading/account'
import { unrealized } from '../trading/engine'
import { Icon } from './Icon'
import './TradeOverlay.css'

interface Line {
  key: string
  price: number
  tone: 'buy' | 'sell' | 'profit' | 'loss'
  tag: string
  qty: number
  detail?: string
  /** Lines with this can be dragged to a new price. */
  move?: (price: number) => string | null
  remove?: { label: string; run: () => string | null }
  extra?: { label: string; title: string; run: () => string | null }[]
}

/** The chart's own position and working orders, drawn as lines that can be dragged. */
export function TradeOverlay({
  symbol,
  controller,
  desk = liveDesk,
}: {
  symbol: string
  controller: ChartController
  /** Bar replay trades on a practice account. */
  desk?: Desk
}): ReactElement | null {
  const { cancel, close, modify, protect, reverse } = desk
  const account = useSyncExternalStore(desk.store.subscribe, desk.store.get)
  const prices = useSyncExternalStore(desk.priceStore.subscribe, desk.priceStore.get)
  const position = account.positions.find((candidate) => candidate.symbol === symbol)
  const orders = account.orders.filter((order) => order.symbol === symbol)
  const [drag, setDrag] = useState<{ key: string; price: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, setPainted] = useState('')

  const price = prices[symbol]
  const lines: Line[] = []
  if (position) {
    const long = position.qty > 0
    const pnl = price === undefined ? 0 : unrealized(position, price)
    const offset = long ? 0.01 : -0.01
    lines.push({
      key: 'position',
      price: position.avgPrice,
      tone: long ? 'buy' : 'sell',
      tag: long ? 'Long' : 'Short',
      qty: Math.abs(position.qty),
      detail: formatSignedPrice(pnl),
      remove: { label: 'Close position', run: () => close(symbol) },
      extra: [
        ...(position.takeProfit === undefined && price
          ? [{ label: 'TP', title: 'Add take profit', run: () => protect(symbol, { takeProfit: price * (1 + offset) }) }]
          : []),
        ...(position.stopLoss === undefined && price
          ? [{ label: 'SL', title: 'Add stop loss', run: () => protect(symbol, { stopLoss: price * (1 - offset) }) }]
          : []),
        { label: '⇅', title: 'Reverse position', run: () => reverse(symbol) },
      ],
    })
    for (const [field, tag, kind] of [
      ['takeProfit', 'TP', 'profit'],
      ['stopLoss', 'SL', 'loss'],
    ] as const) {
      const at = position[field]
      if (at === undefined) continue
      lines.push({
        key: `${field}-${position.openedAt}`,
        price: at,
        tone: kind,
        tag,
        qty: Math.abs(position.qty),
        detail: formatSignedPrice(unrealized(position, drag?.key === `${field}-${position.openedAt}` ? drag.price : at)),
        move: (next) => protect(symbol, { [field]: next }),
        remove: { label: `Remove ${tag}`, run: () => protect(symbol, { [field]: null }) },
      })
    }
  }
  for (const order of orders) {
    lines.push({
      key: order.id,
      price: order.price as number,
      tone: order.side,
      tag: `${order.side === 'buy' ? 'Buy' : 'Sell'} ${order.type}`,
      qty: order.qty,
      move: (next) => modify(order.id, { price: next }),
      remove: { label: 'Cancel order', run: () => cancel(order.id) },
    })
  }

  // Follow pans and zooms: redraw only when a line would actually move.
  const watched = lines.map((line) => line.price).join(',')
  useEffect(() => {
    if (!watched) return
    const at = watched.split(',').map(Number)
    const place = () => setPainted(at.map((value) => Math.round(controller.priceToPixel(value) ?? -1)).join(','))
    place()
    return controller.onPaint(place)
  }, [controller, watched])

  if (lines.length === 0) return null

  const round = (value: number) => Number(value.toPrecision(7))

  function start(event: PointerEvent<HTMLButtonElement>, line: Line) {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ key: line.key, price: line.price })
    setError(null)
  }

  function follow(event: PointerEvent<HTMLButtonElement>, line: Line) {
    if (drag?.key !== line.key) return
    const next = controller.pixelToPrice(event.clientY)
    if (next !== null && next > 0) setDrag({ key: line.key, price: round(next) })
  }

  function drop(line: Line) {
    if (drag?.key !== line.key) return
    if (drag.price !== line.price) setError(line.move?.(drag.price) ?? null)
    setDrag(null)
  }

  /** Arrow keys move a line by 0.1 %, for those who cannot drag. */
  function nudge(event: KeyboardEvent, line: Line) {
    const step = event.key === 'ArrowUp' ? 1.001 : event.key === 'ArrowDown' ? 0.999 : null
    if (step === null) return
    event.preventDefault()
    event.stopPropagation()
    setError(line.move?.(round(line.price * step)) ?? null)
  }

  return (
    <div className="trade-overlay">
      {lines.map((line) => {
        const shown = drag?.key === line.key ? drag.price : line.price
        const y = controller.priceToPixel(shown)
        if (y === null) return null
        const label = `${line.tag} ${line.qty} at ${formatAdaptive(shown)}`
        return (
          <div key={line.key} className={`trade-line is-${line.tone}`} style={{ top: y }}>
            <div className="trade-tag">
              {line.move ? (
                <button
                  type="button"
                  className="trade-handle"
                  aria-label={`${label}. Drag, or use the arrow keys, to move`}
                  onPointerDown={(event) => start(event, line)}
                  onPointerMove={(event) => follow(event, line)}
                  onPointerUp={() => drop(line)}
                  onPointerCancel={() => setDrag(null)}
                  onKeyDown={(event) => nudge(event, line)}
                >
                  {line.tag}
                </button>
              ) : (
                <span className="trade-handle">{line.tag}</span>
              )}
              <b>{line.qty}</b>
              {line.detail && <em>{line.detail}</em>}
              {line.extra?.map((action) => (
                <button key={action.label} type="button" title={action.title} onClick={() => setError(action.run())}>
                  {action.label}
                </button>
              ))}
              {line.remove && (
                <button
                  type="button"
                  title={line.remove.label}
                  aria-label={line.remove.label}
                  onClick={() => setError(line.remove?.run() ?? null)}
                >
                  <Icon name="close" size={11} />
                </button>
              )}
            </div>
            <span className="trade-price">{formatAdaptive(shown)}</span>
          </div>
        )
      })}
      {error && (
        <p className="trade-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
