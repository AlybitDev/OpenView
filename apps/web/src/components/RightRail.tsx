import { Icon, type IconName } from './Icon'
import './RightRail.css'

/** Right-hand sidebar from the reference layout. Panels land in later PRs. */
const ITEMS: readonly { icon: IconName; label: string }[] = [
  { icon: 'note', label: 'Notes' },
  { icon: 'clock', label: 'Alerts' },
  { icon: 'layers', label: 'Objects' },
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

export function RightRail() {
  return (
    <aside className="right-rail" aria-label="Workspace panels">
      <div className="right-rail-buttons">
        {ITEMS.map((item) => (
          <button
            key={item.label}
            type="button"
            className="rail-button"
            title={`${item.label} — not built yet`}
            aria-disabled="true"
          >
            <Icon name={item.icon} size={20} />
          </button>
        ))}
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
