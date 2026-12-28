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
  /** The drawings as this editing session last left them. */
  const leftRef = useRef<Drawing[] | null>(null)
  return (
    <div className="drawing-menu">
      <textarea
        aria-label="Table rows"
        rows={6}
        maxLength={MAX_TABLE_TEXT}
        value={drawing.text ?? ''}
        onFocus={() => {
          leftRef.current = null
        }}
        onChange={(event) => {
          // One editing session is a single undo step, unless something else
          // changed the drawings in between.
          controller.patchSelected({ text: event.target.value }, controller.drawings === leftRef.current)
          leftRef.current = controller.drawings
        }}
      />
      <small>One row per line; separate cells with |</small>
    </div>
  )
}
