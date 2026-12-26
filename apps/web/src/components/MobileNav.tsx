import { Icon, type IconName } from './Icon'
import './MobileNav.css'

interface MobileNavProps {
  view: 'watchlist' | 'chart'
  menuOpen: boolean
  onWatchlist: () => void
  onChart: () => void
  onMenu: () => void
}

interface NavItem {
  id: string
  label: string
  icon: IconName
  active?: boolean
  onClick?: () => void
}

/** Phone bottom navigation: the two working screens and the Menu sheet. */
export function MobileNav({ view, menuOpen, onWatchlist, onChart, onMenu }: MobileNavProps) {
  // The Menu sheet is a destination of its own; while it is open, do not keep
  // the screen behind it lit up as active too.
  const activeView = menuOpen ? null : view
  const items: NavItem[] = [
    {
      id: 'watchlist',
      label: 'Watchlist',
      icon: 'candle',
      active: activeView === 'watchlist',
      onClick: onWatchlist,
    },
    {
      id: 'chart',
      label: 'Chart',
      icon: 'trendline',
      active: activeView === 'chart',
      onClick: onChart,
    },
    {
      id: 'menu',
      label: 'Menu',
      icon: 'more',
      active: menuOpen,
      onClick: onMenu,
    },
  ]

  return (
    <nav className="mobile-nav" aria-label="Primary">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`mobile-nav-item${item.active ? ' is-active' : ''}`}
          aria-pressed={
            item.id === 'watchlist' || item.id === 'chart' ? item.active : undefined
          }
          aria-haspopup={item.id === 'menu' ? 'dialog' : undefined}
          aria-expanded={item.id === 'menu' ? menuOpen : undefined}
          data-popover-trigger={item.id === 'menu' ? true : undefined}
          data-mobile-menu={item.id === 'menu' ? true : undefined}
          title={item.label}
          onClick={item.onClick}
        >
          <Icon name={item.icon} size={21} />
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  )
}
