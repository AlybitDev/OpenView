import type { PointerEvent } from 'react'

interface PanelResizerProps {
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void
}

/** Thin grab bar on the dock's left edge. */
export function PanelResizer({ onPointerDown }: PanelResizerProps) {
  return (
    <div
      className="panel-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize panel"
      onPointerDown={onPointerDown}
    />
  )
}
