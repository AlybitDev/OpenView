import { useRef, type ReactElement } from 'react'
import type { ChartController } from '../chart/controller'

/** Writes as the user types; one editing session is a single undo step. */
export function DrawingTextField({ text, controller }: { text: string; controller: ChartController }): ReactElement {
  const editedRef = useRef(false)
  return (
    <input
      aria-label="Drawing text"
      placeholder="Text"
      value={text}
      maxLength={80}
      onFocus={(event) => {
        editedRef.current = false
        event.target.select()
      }}
      onChange={(event) => {
        controller.patchSelected({ text: event.target.value }, editedRef.current)
        editedRef.current = true
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
      }}
    />
  )
}
