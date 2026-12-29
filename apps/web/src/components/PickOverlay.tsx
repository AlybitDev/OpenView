import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react'
import type { ChartController, PickedBar } from '../chart/controller'
import type { Drawing } from '../chart/drawing/types'
import './PickOverlay.css'

interface PickOverlayProps {
  controller: ChartController
  /** Takes the keyboard, on the chart in use. */
  focus: boolean
  /** The times of the first and last bar chosen, in either order. */
  onRange: (from: number, to: number) => void
  onDrawing: (drawing: Drawing) => void
  onCancel: () => void
}

interface Selection {
  start: PickedBar
  end: PickedBar
  drawing?: Drawing
}

interface Press {
  pointer: number
  x: number
  y: number
  moved: boolean
}

/** How far a pointer may wander and still count as a click. */
const CLICK_SLOP = 4

const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

function describe({ start, end, drawing }: Selection): string {
  if (drawing) return `${drawing.kind.replace(/-/g, ' ')} drawing ${drawing.text ?? ''}`
  const [from, to] = start.time <= end.time ? [start, end] : [end, start]
  return from.time === to.time ? when.format(from.time) : `${when.format(from.time)} to ${when.format(to.time)}`
}

/** Lies over a chart while the user shows the assistant what they mean. */
export function PickOverlay({ controller, focus, onRange, onDrawing, onCancel }: PickOverlayProps): ReactElement {
  const [selection, setSelection] = useState<Selection | null>(null)
  const press = useRef<Press | null>(null)
  const overlay = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (focus) overlay.current?.focus()
  }, [focus])

  function choose({ start, end, drawing }: Selection) {
    setSelection(null)
    if (drawing) onDrawing(drawing)
    else onRange(start.time, end.time)
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    // A second finger must not take over the drag.
    if (event.button !== 0 || press.current) return
    const bar = controller.barAt(event.clientX)
    if (!bar) return
    event.currentTarget.setPointerCapture(event.pointerId)
    press.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
    setSelection({ start: bar, end: bar })
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const held = press.current
    if (!held || held.pointer !== event.pointerId) return
    held.moved ||= Math.hypot(event.clientX - held.x, event.clientY - held.y) > CLICK_SLOP
    const bar = controller.barAt(event.clientX)
    if (bar) setSelection((current) => current && { ...current, end: bar })
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const held = press.current
    if (!held || held.pointer !== event.pointerId) return
    press.current = null
    if (!selection) return
    // A click on a drawing means the drawing; a drag means the bars.
    const drawing = held.moved ? null : controller.drawingUnder(event.clientX, event.clientY)
    choose(drawing ? { ...selection, drawing } : selection)
  }

  function abandon(event: PointerEvent<HTMLDivElement>) {
    if (press.current?.pointer !== event.pointerId) return
    press.current = null
    setSelection(null)
  }

  /** Left and right move over the bars, Shift extends; up and down go through the drawings. */
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return
    const width = event.currentTarget.clientWidth
    const middle = () => controller.barAt(event.currentTarget.getBoundingClientRect().left + width / 2)
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    const turn = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0

    if (step !== 0) {
      const from = selection && !selection.drawing ? selection.end : null
      let bar = from ? controller.barFrom(from.time, step) : middle()
      if (bar && (bar.x < 0 || bar.x > width)) {
        controller.scrollBy(step)
        bar = controller.barFrom(bar.time, 0)
      }
      if (bar) setSelection({ start: event.shiftKey && from && selection ? selection.start : bar, end: bar })
    } else if (turn !== 0) {
      const drawings = controller.visibleDrawings()
      const bar = middle()
      const at = drawings.findIndex((drawing) => drawing.id === selection?.drawing?.id)
      const drawing = drawings[(at + turn + drawings.length) % drawings.length]
      if (drawing && bar) setSelection({ start: bar, end: bar, drawing })
    } else if (event.key === 'Enter' && selection) choose(selection)
    else return
    // Not for the chart, which scrolls on the same keys.
    event.preventDefault()
    event.stopPropagation()
  }

  const band = selection && !selection.drawing ? selection : null

  return (
    <div
      ref={overlay}
      className="pick-overlay"
      role="application"
      tabIndex={0}
      aria-label="Point at the chart. Drag over candles or click a drawing. With the keyboard: left and right choose a bar, Shift extends, up and down choose a drawing, Enter confirms, Escape cancels."
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={abandon}
      onKeyDown={onKeyDown}
    >
      <div className="pick-hint">
        <span>Drag over candles or click a drawing</span>
        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p className="pick-said" role="status">
        {selection ? describe(selection) : ''}
      </p>
      {band && (
        <div
          className="pick-band"
          style={{ left: Math.min(band.start.x, band.end.x), width: Math.max(2, Math.abs(band.end.x - band.start.x)) }}
        />
      )}
    </div>
  )
}
