import type { SidePanelId } from '../sidePanels'
import { Icon, type IconName } from './Icon'
import './RightRail.css'

interface RightRailProps {
  panel: SidePanelId | null
  onPanel: (panel: SidePanelId | null) => void
}

/** Right-hand sidebar: docks the watchlist, alerts and object panels. */
const ITEMS: readonly { icon: IconName; label: string; panel?: SidePanelId }[] = [
  { icon: 'note', label: 'Watchlist', panel: 'watchlist' },
  { icon: 'clock', label: 'Alerts', panel: 'alerts' },
  { icon: 'layers', label: 'Object tree', panel: 'objects' },
  { icon: 'star', label: 'Ideas' },
  { icon: 'target', label: 'Measure' },
  { icon: 'patterns', label: 'Patterns' },
  { icon: 'shapes', label: 'Shapes' },
  { icon: 'calendar', label: 'Calendar' },
  { icon: 'rss', label: 'Streams' },
  { icon: 'bell', label: 'Notifications' },
  { icon: 'chat', label: 'Comments' },
  { icon: 'globe', label: 'Public chats' },
]

export function RightRail({ panel, onPanel }: RightRailProps) {
  return (
    <aside className="right-rail" aria-label="Workspace panels">
      <div className="right-rail-buttons">
        {ITEMS.map((item) => {
          const available = item.panel !== undefined
          const active = available && panel === item.panel
          return (
            <button
              key={item.label}
              type="button"
              className={active ? 'rail-button is-active' : 'rail-button'}
              title={available ? item.label : `${item.label} — not built yet`}
              aria-pressed={available ? active : undefined}
              aria-disabled={available ? undefined : true}
              onClick={() => {
                if (!item.panel) return
                onPanel(active ? null : item.panel)
              }}
            >
              <Icon name={item.icon} size={20} />
            </button>
          )
        })}
      </div>
      <a
        className="rail-button right-rail-help"
        href="https://github.com/AlybitDev/OpenView#readme"
        target="_blank"
        rel="noreferrer"
        title="Help"
      >
        <Icon name="help" size={20} />
      </a>
    </aside>
  )
}
