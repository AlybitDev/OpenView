/** Saved drawing styles, per tool: named templates and one default for new drawings. */
import { isDrawingKind, newDrawing } from '../chart/drawing/registry'
import type { Drawing, DrawingKind } from '../chart/drawing/types'
import { isLevels } from './levels'
import type { StorageLike } from './drawingStore'

export type DrawingLook = Pick<Drawing, 'color' | 'width' | 'style' | 'levels'>

export interface Template {
  name: string
  look: DrawingLook
}

export interface KindTemplates {
  byDefault?: DrawingLook
  named: Template[]
}

export const MAX_TEMPLATES = 20
export const MAX_TEMPLATE_NAME = 40
const STORAGE_KEY = 'openview:templates'
const NONE: KindTemplates = { named: [] }

/** Only what a template carries, so applying one never moves or relabels. */
export function lookOf({ color, width, style, levels }: Drawing): DrawingLook {
  return { color, width, style, ...(levels ? { levels: [...levels] } : {}) }
}

function parseLook(value: unknown): DrawingLook | null {
  const look = value as Partial<DrawingLook> | null
  if (!look || typeof look.color !== 'string' || typeof look.width !== 'number') return null
  if (look.style !== 'solid' && look.style !== 'dashed' && look.style !== 'dotted') return null
  return {
    color: look.color,
    width: look.width,
    style: look.style,
    ...(isLevels(look.levels) ? { levels: look.levels } : {}),
  }
}

export function parseTemplates(raw: string | null): Partial<Record<DrawingKind, KindTemplates>> {
  const result: Partial<Record<DrawingKind, KindTemplates>> = {}
  try {
    const saved = JSON.parse(raw ?? '{}') as Record<string, Partial<KindTemplates> | null>
    for (const [kind, entry] of Object.entries(saved ?? {})) {
      if (!isDrawingKind(kind) || !entry) continue
      const named = (Array.isArray(entry.named) ? entry.named : []).flatMap((template): Template[] => {
        const look = parseLook(template?.look)
        return look && typeof template.name === 'string' ? [{ name: template.name, look }] : []
      })
      const byDefault = parseLook(entry.byDefault)
      result[kind] = { named, ...(byDefault ? { byDefault } : {}) }
    }
  } catch {
    // Unreadable templates start over.
  }
  return result
}

export interface TemplateStore {
  get(kind: DrawingKind): KindTemplates
  /** A template of the same name is replaced; false when there is no name or room. */
  save(kind: DrawingKind, name: string, look: DrawingLook): boolean
  remove(kind: DrawingKind, name: string): void
  setDefault(kind: DrawingKind, look: DrawingLook | null): void
  /** False while the latest change exists only in this tab's memory. */
  isSaved(): boolean
  /** Another tab changed the templates. */
  reload(): void
  subscribe(listener: () => void): () => void
}

export function createTemplateStore(storage: StorageLike | null): TemplateStore {
  let raw: string | null | undefined
  let all: Partial<Record<DrawingKind, KindTemplates>> = {}
  let unsaved = false
  const listeners = new Set<() => void>()

  /** Every change starts from what is stored now, so tabs do not undo each other. */
  function latest(): Partial<Record<DrawingKind, KindTemplates>> {
    // An unwritten change must not be replaced by the older stored text.
    if (unsaved) return all
    let stored = raw ?? null
    try {
      if (storage) stored = storage.getItem(STORAGE_KEY)
    } catch {
      // Blocked storage: templates last for this session.
    }
    if (stored !== raw) {
      raw = stored
      all = parseTemplates(stored)
    }
    return all
  }

  const emit = () => {
    for (const listener of listeners) listener()
  }

  function update(kind: DrawingKind, change: (entry: KindTemplates) => KindTemplates): void {
    const current = latest()
    all = { ...current, [kind]: change(current[kind] ?? NONE) }
    const text = JSON.stringify(all)
    try {
      if (!storage) throw new Error('no storage')
      storage.setItem(STORAGE_KEY, text)
      raw = text
      unsaved = false
    } catch {
      unsaved = true
    }
    emit()
  }

  return {
    get: (kind) => latest()[kind] ?? NONE,
    save(kind, name, look) {
      const clean = name.trim().slice(0, MAX_TEMPLATE_NAME)
      const others = (latest()[kind]?.named ?? []).filter((template) => template.name !== clean)
      if (!clean || others.length >= MAX_TEMPLATES) return false
      update(kind, (entry) => ({ ...entry, named: [...entry.named.filter((t) => t.name !== clean), { name: clean, look }] }))
      return true
    },
    remove(kind, name) {
      update(kind, (entry) => ({ ...entry, named: entry.named.filter((template) => template.name !== name) }))
    },
    setDefault(kind, look) {
      update(kind, ({ named }) => ({ named, ...(look ? { byDefault: look } : {}) }))
    },
    isSaved: () => !unsaved,
    reload: emit,
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
  }
}

function browserStorage(): StorageLike | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const templateStore = createTemplateStore(typeof window === 'undefined' ? null : browserStorage())

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) templateStore.reload()
  })
}

/** A new drawing in the tool's saved default look, however it was made. */
export function newStyledDrawing(...args: Parameters<typeof newDrawing>): Drawing {
  return { ...newDrawing(...args), ...templateStore.get(args[0]).byDefault }
}
