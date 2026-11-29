export const MIN_PANEL_WIDTH = 340
export const MAX_PANEL_WIDTH = 720
export const DEFAULT_PANEL_WIDTH = 560

const STORAGE_KEY = 'openview:panelWidth'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Keeps the dock usable beside the chart and the rails. */
export function clampPanelWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_PANEL_WIDTH
  return Math.round(Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, width)))
}

export function loadPanelWidth(storage: StorageLike): number {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (raw === null) return DEFAULT_PANEL_WIDTH
    return clampPanelWidth(Number(raw))
  } catch {
    return DEFAULT_PANEL_WIDTH
  }
}

export function savePanelWidth(storage: StorageLike, width: number): void {
  try {
    storage.setItem(STORAGE_KEY, String(clampPanelWidth(width)))
  } catch {
    // Best effort: the current session keeps its width.
  }
}
