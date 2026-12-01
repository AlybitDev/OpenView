import { useEffect, useRef, type ReactNode } from 'react'
import { useMediaQuery } from '../hooks/useMediaQuery'

interface PopoverProps {
  open: boolean
  onClose: () => void
  children: ReactNode
  /** Extra class for width/padding variants. */
  className?: string
  /** Extra class for the phone backdrop, so a sheet can clear the bottom nav. */
  backdropClassName?: string
  label?: string
}

/**
 * A small anchored menu. Closes on outside pointer-down and Escape. The trigger
 * carries `data-popover-trigger` so the click that opened the menu does not
 * immediately close it again.
 */
export function Popover({
  open,
  onClose,
  children,
  className = '',
  backdropClassName = '',
  label,
}: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  const sheet = useMediaQuery('(max-width: 760px)')

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Element)) return
      if (ref.current?.contains(target)) return
      if (target.closest('[data-popover-trigger]')) return
      closeRef.current()
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      // Return focus to whatever opened the menu; the dialog is about to be
      // removed and focus would otherwise fall back to the document body.
      const opener = document.querySelector<HTMLElement>(
        '[data-popover-trigger][aria-expanded="true"]',
      )
      closeRef.current()
      opener?.focus()
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  if (!open) return null

  return (
    <>
      {sheet && (
        <button
          type="button"
          className={`popover-backdrop ${backdropClassName}`.trim()}
          aria-label="Close menu"
          aria-hidden="true"
          tabIndex={-1}
          onClick={onClose}
        />
      )}
      <div className={`popover ${className}`.trim()} ref={ref} role="dialog" aria-label={label}>
        {children}
      </div>
    </>
  )
}
