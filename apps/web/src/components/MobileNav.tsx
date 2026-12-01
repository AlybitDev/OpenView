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
  planned?: boolean
  onClick?: () => void
}

/** Phone bottom navigation: the two working screens and the Menu sheet. */
export function MobileNav({ view, menuOpen, onWatchlist, onChart, onMenu }: MobileNavProps) {
  const items: NavItem[] = [
    {
      id: 'watchlist',
      label: 'Watchlist',
      icon: 'candle',
      active: view === 'watchlist',
      onClick: onWatchlist,
    },
    {
      id: 'chart',
      label: 'Chart',
      icon: 'trendline',
      active: view === 'chart',
      onClick: onChart,
    },
    { id: 'explore', label: 'Explore', icon: 'globe', planned: true },
    { id: 'community', label: 'Community', icon: 'chat', planned: true },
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
          aria-current={item.id !== 'menu' && item.active ? 'page' : undefined}
          aria-haspopup={item.id === 'menu' ? 'dialog' : undefined}
          aria-expanded={item.id === 'menu' ? menuOpen : undefined}
          aria-disabled={item.planned ? true : undefined}
          data-popover-trigger={item.id === 'menu' ? true : undefined}
          disabled={item.planned}
          title={item.planned ? `${item.label} — planned` : item.label}
          onClick={item.onClick}
        >
          <Icon name={item.icon} size={21} />
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  )
}
