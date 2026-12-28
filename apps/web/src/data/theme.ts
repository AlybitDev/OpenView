/** Dark or white glass: remembered, and shared by the page and the canvases. */
export const THEMES = ['dark', 'light'] as const

export type ThemeName = (typeof THEMES)[number]

const STORAGE_KEY = 'openview:theme'

export interface ThemeStore {
  get(): ThemeName
  /** False when the choice could not be saved and lasts for this tab only. */
  set(theme: ThemeName): boolean
  subscribe(listener: () => void): () => void
}

function savedTheme(): ThemeName {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/** Marks the page, so the style sheets follow. */
function paintPage(theme: ThemeName): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = theme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'light' ? '#eef1f8' : '#131722')
}

/** Cross-fades the whole page where the browser can and the person wants it. */
function transition(change: () => void): void {
  const animate =
    typeof document !== 'undefined' &&
    'startViewTransition' in document &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (animate) document.startViewTransition(change)
  else change()
}

export function createThemeStore(): ThemeStore {
  let current: ThemeName | null = null
  const listeners = new Set<() => void>()

  function get(): ThemeName {
    if (current === null) {
      current = savedTheme()
      paintPage(current)
    }
    return current
  }

  return {
    get,
    set(theme) {
      const changed = theme !== get()
      current = theme
      // Written even when unchanged: another tab may have saved the other one.
      let saved = true
      try {
        localStorage.setItem(STORAGE_KEY, theme)
      } catch {
        saved = false
      }
      if (changed) {
        transition(() => {
          paintPage(theme)
          for (const listener of listeners) listener()
        })
      }
      return saved
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export const themeStore = createThemeStore()
