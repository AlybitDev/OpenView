import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  clampPanelWidth,
  DEFAULT_PANEL_WIDTH,
  loadPanelWidth,
  savePanelWidth,
  type StorageLike,
} from '../data/panelWidth'

export interface PanelWidthState {
  width: number
  startResize: (event: ReactPointerEvent) => void
  resizeBy: (delta: number) => void
  resizeTo: (width: number) => void
}

/**
 * Width currently painted on screen. CSS caps the dock at 48vw on narrow
 * windows, so a saved width can be larger than what the user sees; drags and
 * keyboard steps must start from the painted width or they feel dead.
 */
function displayedWidth(fallback: number): number {
  const panel = document.querySelector<HTMLElement>('.side-panel')
  return panel ? Math.round(panel.getBoundingClientRect().width) : fallback
}

/**
 * Drag and keyboard resizing for the right dock. Dragging the handle left
 * widens the panel; the width is remembered across reloads.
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
  const cleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    widthRef.current = width
  }, [width])

  useEffect(
    () => () => {
      cleanupRef.current?.()
    },
    [],
  )

  const startResize = useCallback(
    (event: ReactPointerEvent) => {
      event.preventDefault()
      const startX = event.clientX
      const startWidth = displayedWidth(widthRef.current)
      let latest = startWidth

      function cleanup() {
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', handleUp)
        window.removeEventListener('pointercancel', handleCancel)
        document.body.classList.remove('is-resizing-panel')
        cleanupRef.current = null
      }

      function handleMove(move: PointerEvent) {
        latest = clampPanelWidth(startWidth + startX - move.clientX)
        setWidth(latest)
      }

      function handleUp() {
        cleanup()
        if (storage) savePanelWidth(storage, latest)
      }

      function handleCancel() {
        cleanup()
      }

      cleanupRef.current = cleanup
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp, { once: true })
      window.addEventListener('pointercancel', handleCancel, { once: true })
      document.body.classList.add('is-resizing-panel')
    },
    [storage],
  )

  const resizeBy = useCallback(
    (delta: number) => {
      const next = clampPanelWidth(displayedWidth(widthRef.current) + delta)
      widthRef.current = next
      setWidth(next)
      if (storage) savePanelWidth(storage, next)
    },
    [storage],
  )

  const resizeTo = useCallback(
    (next: number) => {
      const clamped = clampPanelWidth(next)
      widthRef.current = clamped
      setWidth(clamped)
      if (storage) savePanelWidth(storage, clamped)
    },
    [storage],
  )

  return { width, startResize, resizeBy, resizeTo }
}
