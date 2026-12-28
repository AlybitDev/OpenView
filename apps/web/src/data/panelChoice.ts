import type { SidePanelId } from '../sidePanels'

const KEY = 'openview:panel'
const PANELS: readonly SidePanelId[] = ['agent', 'watchlist', 'alerts', 'objects', 'trade']

/** The assistant is open by default where there is room beside the chart. */
export function initialPanel(): SidePanelId | null {
  if (window.matchMedia('(max-width: 900px)').matches) return null
  try {
    const saved = window.localStorage.getItem(KEY)
    if (saved === 'none') return null
    return PANELS.find((panel) => panel === saved) ?? 'agent'
  } catch {
    return 'agent'
  }
}

export function savePanel(panel: SidePanelId | null): void {
  try {
    // A phone's full-screen sheet must not change what a desktop opens with.
    if (!window.matchMedia('(max-width: 900px)').matches) window.localStorage.setItem(KEY, panel ?? 'none')
  } catch {
    // Private mode: the default applies next time.
  }
}
