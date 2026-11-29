import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { clampPanelWidth, DEFAULT_PANEL_WIDTH, loadPanelWidth, savePanelWidth, type StorageLike } from '../data/panelWidth'

export interface PanelWidthState {
  width: number
  startResize: (event: ReactPointerEvent) => void
}

/**
 * Drag-to-resize for the right dock. The handle sits on the dock's left edge, so
 * dragging left widens it. The width is remembered across reloads.
 */
export function usePanelWidth(): PanelWidthState {
  const storage = useMemo<StorageLike | null>(() => {
    try {
      return window.localStorage
    } catch {
      return null
    }
  }, [])
  const [width, setWidth] = useState(() =>
    storage ? loadPanelWidth(storage) : DEFAULT_PANEL_WIDTH,
  )
  const widthRef = useRef(width)

  useEffect(() => {
    widthRef.current = width
  }, [width])

  const startResize = useCallback(
    (event: ReactPointerEvent) => {
      event.preventDefault()
      const startX = event.clientX
      const startWidth = widthRef.current
      let latest = startWidth

      const handleMove = (move: PointerEvent) => {
        latest = clampPanelWidth(startWidth + startX - move.clientX)
        setWidth(latest)
      }

      const handleUp = () => {
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', handleUp)
        document.body.classList.remove('is-resizing-panel')
        if (storage) savePanelWidth(storage, latest)
      }

      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp, { once: true })
      document.body.classList.add('is-resizing-panel')
    },
    [storage],
  )

  return { width, startResize }
}
