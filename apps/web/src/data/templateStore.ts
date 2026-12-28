/** Saved drawing styles, per tool: named templates and one default for new drawings. */
import { isDrawingKind } from '../chart/drawing/registry'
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

export function createTemplateStore(storage: StorageLike | null) {
  let raw: string | null = null
  try {
    raw = storage?.getItem(STORAGE_KEY) ?? null
  } catch {
    // Blocked storage: templates last for this session.
  }
  let all = parseTemplates(raw)
  const listeners = new Set<() => void>()

  function update(kind: DrawingKind, change: (entry: KindTemplates) => KindTemplates): void {
    all = { ...all, [kind]: change(all[kind] ?? NONE) }
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(all))
    } catch {
      // Full or blocked: the change still holds until reload.
    }
    for (const listener of listeners) listener()
  }

  return {
    get: (kind: DrawingKind): KindTemplates => all[kind] ?? NONE,
    /** A template of the same name is replaced. */
    save(kind: DrawingKind, name: string, look: DrawingLook): boolean {
      const clean = name.trim().slice(0, MAX_TEMPLATE_NAME)
      const others = (all[kind]?.named ?? []).filter((template) => template.name !== clean)
      if (!clean || others.length >= MAX_TEMPLATES) return false
      update(kind, (entry) => ({ ...entry, named: [...others, { name: clean, look }] }))
      return true
    },
    remove(kind: DrawingKind, name: string): void {
      update(kind, (entry) => ({ ...entry, named: entry.named.filter((template) => template.name !== name) }))
    },
    setDefault(kind: DrawingKind, look: DrawingLook | null): void {
      update(kind, ({ named }) => ({ named, ...(look ? { byDefault: look } : {}) }))
    },
    subscribe(listener: () => void): () => void {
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
