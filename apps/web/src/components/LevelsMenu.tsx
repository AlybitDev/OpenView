import { useState, type FormEvent, type ReactElement } from 'react'
import { TOOLS } from '../chart/drawing/registry'
import type { Drawing } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'
import { MAX_LEVELS, toggleLevel } from '../data/levels'

interface LevelsMenuProps {
  drawing: Drawing
  controller: ChartController
}

/** Which ratios a levelled tool shows. */
export function LevelsMenu({ drawing, controller }: LevelsMenuProps): ReactElement {
  const [custom, setCustom] = useState('')
  const defaults = TOOLS[drawing.kind].levels ?? []
  const shown = drawing.levels ?? [...defaults]
  const choices = [...new Set([...defaults, ...shown])].sort((a, b) => a - b)

  function add(event: FormEvent) {
    event.preventDefault()
    const level = Number(custom)
    if (custom.trim() === '' || !Number.isFinite(level) || Math.abs(level) > 1000) return
    if (!shown.includes(level) && shown.length < MAX_LEVELS) controller.patchSelected({ levels: toggleLevel(shown, level) })
    setCustom('')
  }

  return (
    <div className="drawing-menu" role="group" aria-label="Levels">
      <div className="drawing-levels">
        {choices.map((level) => (
          <label key={level}>
            <input
              type="checkbox"
              checked={shown.includes(level)}
              // A drawing with more would not load again.
              disabled={!shown.includes(level) && shown.length >= MAX_LEVELS}
              onChange={() => controller.patchSelected({ levels: toggleLevel(shown, level) })}
            />
            {level}
          </label>
        ))}
      </div>
      <form onSubmit={add} noValidate>
        <input type="number" step="any" placeholder="Add a level" aria-label="New level" value={custom} onChange={(event) => setCustom(event.target.value)} />
        <button type="submit">Add</button>
      </form>
      <button type="button" onClick={() => controller.patchSelected({ levels: undefined })}>
        Reset levels
      </button>
    </div>
  )
}
