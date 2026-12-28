import { useState, useSyncExternalStore, type FormEvent, type ReactElement } from 'react'
import { TOOLS } from '../chart/drawing/registry'
import type { Drawing } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'
import { MAX_LEVELS, toggleLevel } from '../data/levels'
import { lookOf, MAX_TEMPLATE_NAME, templateStore } from '../data/templateStore'

interface ExtrasProps {
  drawing: Drawing
  controller: ChartController
}

/** Which ratios a levelled tool shows. */
export function LevelsMenu({ drawing, controller }: ExtrasProps): ReactElement {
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

/** Save this look, apply a saved one, or make it the start of new drawings. */
export function TemplateMenu({ drawing, controller }: ExtrasProps): ReactElement {
  const [name, setName] = useState('')
  const { named, byDefault } = useSyncExternalStore(templateStore.subscribe, () => templateStore.get(drawing.kind))

  function save(event: FormEvent) {
    event.preventDefault()
    if (templateStore.save(drawing.kind, name, lookOf(drawing))) setName('')
  }

  return (
    <div className="drawing-menu" role="group" aria-label="Templates">
      <form onSubmit={save}>
        <input placeholder="Template name" aria-label="Template name" maxLength={MAX_TEMPLATE_NAME} value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" disabled={name.trim() === ''}>
          Save
        </button>
      </form>
      {named.map((template) => (
        <div key={template.name} className="drawing-template">
          <button type="button" onClick={() => controller.patchSelected({ levels: undefined, ...template.look })}>
            <i style={{ background: template.look.color }} />
            {template.name}
          </button>
          <button type="button" aria-label={`Delete template ${template.name}`} onClick={() => templateStore.remove(drawing.kind, template.name)}>
            ×
          </button>
        </div>
      ))}
      <button type="button" onClick={() => templateStore.setDefault(drawing.kind, lookOf(drawing))}>
        Use for new {TOOLS[drawing.kind].label.toLowerCase()} drawings
      </button>
      {byDefault && (
        <button type="button" onClick={() => templateStore.setDefault(drawing.kind, null)}>
          Restore the original default
        </button>
      )}
    </div>
  )
}
