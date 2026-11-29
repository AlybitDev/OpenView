import type { KeyboardEvent, PointerEvent } from 'react'

interface PanelResizerProps {
  width: number
  min: number
  max: number
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void
  onResizeBy: (delta: number) => void
  onResizeTo: (width: number) => void
}

/** Thin grab bar on the dock's left edge, draggable and keyboard operable. */
export function PanelResizer({
  width,
  min,
  max,
  onPointerDown,
  onResizeBy,
  onResizeTo,
}: PanelResizerProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = 16
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onResizeBy(step)
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      onResizeBy(-step)
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      onResizeTo(min)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      onResizeTo(max)
    }
  }

  return (
    <div
      className="panel-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panel"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={Math.round(width)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={handleKeyDown}
    />
  )
}
