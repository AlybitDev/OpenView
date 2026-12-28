import { useSyncExternalStore } from 'react'
import { themeStore, type ThemeName } from '../data/theme'

export function useTheme(): ThemeName {
  return useSyncExternalStore(themeStore.subscribe, themeStore.get)
}
