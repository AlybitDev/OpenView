import { Icon, type IconName } from './Icon'
import { Popover } from './Popover'
import './MobileMenu.css'

interface MobileMenuProps {
  open: boolean
  onClose: () => void
  onWatchlist: () => void
  onAlerts: () => void
  onObjects: () => void
  onIndicators: () => void
  onDrawings: () => void
  onFullscreen: () => void
}

interface MenuRow {
  label: string
  icon: IconName
  onSelect: () => void
}

/**
 * Compact phone menu for the panels and chart actions that do not have a
 * bottom-bar destination of their own.
 */
export function MobileMenu({
  open,
  onClose,
  onWatchlist,
  onAlerts,
  onObjects,
  onIndicators,
  onDrawings,
  onFullscreen,
}: MobileMenuProps) {
  function choose(action: () => void) {
    action()
    onClose()
  }

  const panels: MenuRow[] = [
    { label: 'Watchlist', icon: 'candle', onSelect: () => choose(onWatchlist) },
    { label: 'Alerts', icon: 'bell', onSelect: () => choose(onAlerts) },
    { label: 'Object tree', icon: 'layers', onSelect: () => choose(onObjects) },
  ]
  const chart: MenuRow[] = [
    { label: 'Indicators', icon: 'indicator', onSelect: () => choose(onIndicators) },
    { label: 'Drawing tools', icon: 'trendline', onSelect: () => choose(onDrawings) },
    { label: 'Fullscreen', icon: 'fullscreen', onSelect: () => choose(onFullscreen) },
  ]

  return (
    <Popover open={open} onClose={onClose} label="Menu" className="mobile-menu">
      <span className="mobile-menu-grabber" aria-hidden="true" />
      <div className="menu-list">
        <h2 className="mobile-menu-title">Menu</h2>

        <h3 className="menu-heading">Panels</h3>
        {panels.map((row) => (
          <MenuRow key={row.label} row={row} />
        ))}

        <h3 className="menu-heading">Chart</h3>
        {chart.map((row) => (
          <MenuRow key={row.label} row={row} />
        ))}
      </div>
    </Popover>
  )
}

function MenuRow({ row }: { row: MenuRow }) {
  return (
    <button type="button" className="menu-row" onClick={row.onSelect}>
      <Icon name={row.icon} size={18} />
      <span>{row.label}</span>
    </button>
  )
}
