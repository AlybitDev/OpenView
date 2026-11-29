import {
  LAYOUTS,
  type LayoutCount,
  type LayoutSync,
  type LayoutSyncKey,
} from '../chart/layouts'
import { Icon } from './Icon'
import './LayoutMenu.css'

interface LayoutMenuProps {
  layout: LayoutCount
  sync: LayoutSync
  onLayout: (count: LayoutCount) => void
  onSync: (key: LayoutSyncKey) => void
}

const SYNC_ITEMS: readonly { key: LayoutSyncKey; label: string; available: boolean }[] = [
  { key: 'symbol', label: 'Symbol', available: true },
  { key: 'interval', label: 'Interval', available: true },
  { key: 'crosshair', label: 'Crosshair', available: false },
  { key: 'time', label: 'Time', available: false },
  { key: 'dateRange', label: 'Date range', available: false },
]

/** Grid picker and link settings for the multi-chart workspace. */
export function LayoutMenu({ layout, sync, onLayout, onSync }: LayoutMenuProps) {
  return (
    <div className="layout-menu">
      {LAYOUTS.map((spec) => (
        <button
          key={spec.count}
          type="button"
          className={spec.count === layout ? 'layout-row is-active' : 'layout-row'}
          aria-pressed={spec.count === layout}
          onClick={() => onLayout(spec.count)}
        >
          <span className="layout-number">{spec.count}</span>
          <span
            className="layout-icon"
            style={{
              gridTemplateColumns: `repeat(${spec.columns}, 1fr)`,
              gridTemplateRows: `repeat(${spec.rows}, 1fr)`,
            }}
            aria-hidden="true"
          >
            {Array.from({ length: spec.count }, (_, index) => (
              <i key={index} />
            ))}
          </span>
          {spec.count === layout && <Icon name="check" size={15} />}
        </button>
      ))}

      <div className="layout-sync">
        <p className="menu-heading">Sync in layout</p>
        {SYNC_ITEMS.map((item) => (
          <div key={item.key} className="sync-row">
            <span className={item.available ? '' : 'is-planned'}>
              {item.label}
              {!item.available && <small>soon</small>}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={sync[item.key]}
              aria-label={`Sync ${item.label}`}
              disabled={!item.available}
              title={item.available ? undefined : `${item.label} sync is not built yet`}
              className="toggle"
              onClick={() => onSync(item.key)}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
