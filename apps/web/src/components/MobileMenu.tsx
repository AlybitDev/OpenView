import { useEffect, useRef } from 'react'
import { themeStore } from '../data/theme'
import { useTheme } from '../hooks/useTheme'
import { Icon, type IconName } from './Icon'
import { Popover } from './Popover'
import './MobileMenu.css'

interface MobileMenuProps {
  open: boolean
  onClose: () => void
  onAssistant: () => void
  onWatchlist: () => void
  onAlerts: () => void
  onObjects: () => void
  onTrade: () => void
  onIndicators: () => void
  onDrawings: () => void
  onFullscreen: () => void
}

interface MenuRow {
  label: string
  icon: IconName
  onSelect: () => void
  /** Where focus should land after the sheet closes. */
  focus: 'panel' | 'menu' | 'none'
}

/**
 * Compact phone menu for the panels and chart actions that do not have a
 * bottom-bar destination of their own.
 */
export function MobileMenu({
  open,
  onClose,
  onAssistant,
  onWatchlist,
  onAlerts,
  onObjects,
  onTrade,
  onIndicators,
  onDrawings,
  onFullscreen,
}: MobileMenuProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const theme = useTheme()

  useEffect(() => {
    if (!open) return
    // The Menu is a non-modal sheet: move focus into it, but do not trap it.
    listRef.current?.querySelector<HTMLButtonElement>('.menu-row')?.focus()
  }, [open])

  function choose(row: MenuRow) {
    row.onSelect()
    onClose()
    if (row.focus === 'none') return

    const selector = row.focus === 'panel' ? '.side-panel .panel-close' : '[data-mobile-menu]'
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(selector)
      const fallback = document.querySelector<HTMLElement>('[data-mobile-menu]')
      ;(target ?? fallback)?.focus()
    })
  }

  const panels: MenuRow[] = [
    { label: 'Assistant', icon: 'chat', onSelect: onAssistant, focus: 'panel' },
    { label: 'Watchlist', icon: 'candle', onSelect: onWatchlist, focus: 'panel' },
    { label: 'Alerts', icon: 'bell', onSelect: onAlerts, focus: 'panel' },
    { label: 'Order panel', icon: 'trade', onSelect: onTrade, focus: 'panel' },
    { label: 'Object tree', icon: 'layers', onSelect: onObjects, focus: 'panel' },
  ]
  const chart: MenuRow[] = [
    { label: 'Indicators', icon: 'indicator', onSelect: onIndicators, focus: 'none' },
    { label: 'Drawing tools', icon: 'trendline', onSelect: onDrawings, focus: 'none' },
    {
      label: theme === 'light' ? 'Dark theme' : 'White theme',
      icon: theme === 'light' ? 'moon' : 'sun',
      onSelect: () => themeStore.set(theme === 'light' ? 'dark' : 'light'),
      focus: 'menu',
    },
    { label: 'Fullscreen', icon: 'fullscreen', onSelect: onFullscreen, focus: 'menu' },
  ]

  return (
    <Popover
      open={open}
      onClose={onClose}
      label="Menu"
      className="mobile-menu"
      backdropClassName="mobile-menu-backdrop"
    >
      <span className="mobile-menu-grabber" aria-hidden="true" />
      <div className="menu-list" ref={listRef}>
        <h2 className="mobile-menu-title">Menu</h2>

        <h3 className="menu-heading">Panels</h3>
        {panels.map((row) => (
          <MenuRow key={row.label} row={row} onChoose={() => choose(row)} />
        ))}

        <h3 className="menu-heading">Chart</h3>
        {chart.map((row) => (
          <MenuRow key={row.label} row={row} onChoose={() => choose(row)} />
        ))}
      </div>
    </Popover>
  )
}

function MenuRow({ row, onChoose }: { row: MenuRow; onChoose: () => void }) {
  return (
    <button type="button" className="menu-row" onClick={onChoose}>
      <Icon name={row.icon} size={18} />
      <span>{row.label}</span>
    </button>
  )
}
