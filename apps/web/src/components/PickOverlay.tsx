import { useState, type PointerEvent, type ReactElement } from 'react'
import type { ChartController } from '../chart/controller'
import type { Drawing } from '../chart/drawing/types'
import './PickOverlay.css'

interface PickOverlayProps {
  controller: ChartController
  onRange: (from: number, to: number) => void
  onDrawing: (drawing: Drawing) => void
}

interface Drag {
  index: number
  x: number
  endIndex: number
  endX: number
}

/** Lies over a chart while the user shows the assistant what they mean. */
export function PickOverlay({ controller, onRange, onDrawing }: PickOverlayProps): ReactElement {
  const [drag, setDrag] = useState<Drag | null>(null)

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return
    const bar = controller.barAt(event.clientX)
    if (!bar) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({ index: bar.index, x: bar.x, endIndex: bar.index, endX: bar.x })
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const bar = controller.barAt(event.clientX)
    if (bar) setDrag((current) => current && { ...current, endIndex: bar.index, endX: bar.x })
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!drag) return
    setDrag(null)
    // A click that hit a drawing means the drawing; a drag means the bars.
    const drawing = drag.index === drag.endIndex ? controller.drawingUnder(event.clientX, event.clientY) : null
    if (drawing) onDrawing(drawing)
    else onRange(drag.index, drag.endIndex)
  }

  return (
    <div
      className="pick-overlay"
      role="application"
      aria-label="Drag over candles or click a drawing. Press Escape to cancel."
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={() => setDrag(null)}
    >
      <p className="pick-hint">Drag over candles or click a drawing · Esc to cancel</p>
      {drag && (
        <div
          className="pick-band"
          style={{ left: Math.min(drag.x, drag.endX), width: Math.max(2, Math.abs(drag.endX - drag.x)) }}
        />
      )}
    </div>
  )
}
