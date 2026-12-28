import type { ReactElement } from 'react'
import { TOOLS } from '../chart/drawing/registry'
import { EMOJIS } from '../chart/drawing/tools/media'
import type { Drawing } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'

interface ChoiceMenuProps {
  drawing: Drawing
  controller: ChartController
}

/** Buttons for tools whose text is picked rather than typed. */
export function ChoiceMenu({ drawing, controller }: ChoiceMenuProps): ReactElement {
  const choices = drawing.kind === 'emoji' ? EMOJIS : (TOOLS[drawing.kind].choices ?? [])
  return (
    <div className="drawing-menu drawing-choices" role="group" aria-label="Choices">
      {choices.map((choice) => (
        <button key={choice} type="button" aria-pressed={drawing.text === choice} onClick={() => controller.patchSelected({ text: choice })}>
          {choice}
        </button>
      ))}
    </div>
  )
}
