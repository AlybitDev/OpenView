import { useRef, type ReactElement } from 'react'
import { MAX_TABLE_TEXT } from '../data/picture'
import type { Drawing } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'

interface TableEditorProps {
  drawing: Drawing
  controller: ChartController
}

/** The rows of a table, one per line. */
export function TableEditor({ drawing, controller }: TableEditorProps): ReactElement {
  const editedRef = useRef(false)
  return (
    <div className="drawing-menu">
      <textarea
        aria-label="Table rows"
        rows={6}
        maxLength={MAX_TABLE_TEXT}
        value={drawing.text ?? ''}
        onFocus={() => {
          editedRef.current = false
        }}
        onChange={(event) => {
          // One editing session is a single undo step.
          controller.patchSelected({ text: event.target.value }, editedRef.current)
          editedRef.current = true
        }}
      />
      <small>One row per line; separate cells with |</small>
    </div>
  )
}
