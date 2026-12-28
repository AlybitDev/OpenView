import { useState, useSyncExternalStore, type FormEvent, type ReactElement } from 'react'
import { TOOLS } from '../chart/drawing/registry'
import type { Drawing } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'
import { lookOf, MAX_TEMPLATE_NAME, MAX_TEMPLATES, templateStore } from '../data/templateStore'

interface TemplateMenuProps {
  drawing: Drawing
  controller: ChartController
}

/** Save this look, apply a saved one, or make it the start of new drawings. */
export function TemplateMenu({ drawing, controller }: TemplateMenuProps): ReactElement {
  const [name, setName] = useState('')
  const [full, setFull] = useState(false)
  const saved = useSyncExternalStore(templateStore.subscribe, templateStore.isSaved)
  const { named, byDefault } = useSyncExternalStore(templateStore.subscribe, () => templateStore.get(drawing.kind))

  function save(event: FormEvent) {
    event.preventDefault()
    const kept = templateStore.save(drawing.kind, name, lookOf(drawing))
    setFull(!kept)
    if (kept) setName('')
  }

  return (
    <div className="drawing-menu" role="group" aria-label="Templates">
      <form onSubmit={save}>
        <input placeholder="Template name" aria-label="Template name" maxLength={MAX_TEMPLATE_NAME} value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit" disabled={name.trim() === ''}>
          Save
        </button>
      </form>
      {full && (
        <p role="alert">
          This tool has {MAX_TEMPLATES} templates. Delete one, or reuse its name to replace it.
        </p>
      )}
      {!saved && <p role="alert">This browser is not saving templates. Changes are lost on reload.</p>}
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
