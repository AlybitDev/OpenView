import { TOOLS } from '../chart/drawing/registry'
import type { Drawing, LineStyle } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'
import { Icon } from './Icon'
import './DrawingToolbar.css'

const COLORS = ['#4c8dff', '#2ebd85', '#f6465d', '#ffd166', '#c77dff', '#45b7a8', '#f2a65a', '#e6edf3']
const WIDTHS = [1, 1.5, 2.5, 4]
const STYLES: readonly LineStyle[] = ['solid', 'dashed', 'dotted']

interface DrawingToolbarProps {
  drawing: Drawing
  controller: ChartController
}

/** Floating settings for the selected drawing. */
export function DrawingToolbar({ drawing, controller }: DrawingToolbarProps) {
  const tool = TOOLS[drawing.kind]
  const nextWidth = WIDTHS[(WIDTHS.indexOf(drawing.width) + 1) % WIDTHS.length] ?? 1.5
  const nextStyle = STYLES[(STYLES.indexOf(drawing.style) + 1) % STYLES.length] ?? 'solid'

  return (
    <div className="drawing-toolbar" role="toolbar" aria-label={`${tool.label} settings`}>
      <span className="drawing-toolbar-name">{tool.label}</span>
      <div className="drawing-swatches" role="group" aria-label="Colour">
        {COLORS.map((color) => (
          <button
            key={color}
            type="button"
            style={{ background: color }}
            aria-label={`Colour ${color}`}
            aria-pressed={drawing.color === color}
            onClick={() => controller.patchSelected({ color })}
          />
        ))}
      </div>
      <button type="button" title="Line width" onClick={() => controller.patchSelected({ width: nextWidth })}>
        {drawing.width}px
      </button>
      <button type="button" title="Line style" onClick={() => controller.patchSelected({ style: nextStyle })}>
        {drawing.style === 'solid' ? '───' : drawing.style === 'dashed' ? '– – –' : '· · ·'}
      </button>
      {tool.text !== undefined && (
        <TextField key={drawing.id} initial={drawing.text ?? ''} controller={controller} />
      )}
      <button
        type="button"
        title={drawing.locked ? 'Unlock' : 'Lock'}
        aria-pressed={drawing.locked === true}
        onClick={() => controller.patchSelected({ locked: !drawing.locked })}
      >
        <Icon name="lock" size={15} />
      </button>
      <button type="button" title="Duplicate (Ctrl+C, Ctrl+V)" onClick={() => controller.cloneSelected()}>
        <Icon name="layers" size={15} />
      </button>
      <button type="button" title="Delete (Del)" disabled={drawing.locked} onClick={() => controller.removeSelected()}>
        <Icon name="trash" size={15} />
      </button>
    </div>
  )
}

/** Writes as the user types; the whole edit is a single undo step. */
function TextField({ initial, controller }: { initial: string; controller: ChartController }) {
  return (
    <input
      aria-label="Drawing text"
      placeholder="Text"
      defaultValue={initial}
      maxLength={80}
      onFocus={(event) => {
        event.target.select()
        // One step now, so the amends below undo back to the original.
        controller.patchSelected({})
      }}
      onChange={(event) => controller.patchSelected({ text: event.target.value }, true)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
      }}
    />
  )
}
