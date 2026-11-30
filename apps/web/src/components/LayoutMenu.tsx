import { useRef, useState, type FormEvent } from 'react'
import {
  LAYOUTS,
  type LayoutCount,
  type LayoutSync,
  type LayoutSyncKey,
} from '../chart/layouts'
import { MAX_LAYOUT_NAME, type SavedLayout } from '../data/savedLayouts'
import { Icon } from './Icon'
import './LayoutMenu.css'

interface LayoutMenuProps {
  layout: LayoutCount
  sync: LayoutSync
  savedLayouts: readonly SavedLayout[]
  onLayout: (count: LayoutCount) => void
  onSync: (key: LayoutSyncKey) => void
  onSave: (name: string) => void
  onApplySaved: (id: string) => void
  onDeleteSaved: (id: string) => void
}

const SYNC_ITEMS: readonly { key: LayoutSyncKey; label: string; available: boolean }[] = [
  { key: 'symbol', label: 'Symbol', available: true },
  { key: 'interval', label: 'Interval', available: true },
  { key: 'crosshair', label: 'Crosshair', available: false },
  { key: 'time', label: 'Time', available: false },
  { key: 'dateRange', label: 'Date range', available: false },
]

function savedSummary(layout: SavedLayout): string {
  const count = `${layout.panes.length} chart${layout.panes.length === 1 ? '' : 's'}`
  const symbols = [...new Set(layout.panes.map((pane) => pane.symbol))].slice(0, 2).join(', ')
  return symbols ? `${count} · ${symbols}` : count
}

/** Grid picker, link toggles and named workspace layouts. */
export function LayoutMenu({
  layout,
  sync,
  savedLayouts,
  onLayout,
  onSync,
  onSave,
  onApplySaved,
  onDeleteSaved,
}: LayoutMenuProps) {
  const [name, setName] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    onSave(trimmed)
    setName('')
  }

  function deleteSaved(id: string) {
    onDeleteSaved(id)
    // The row's delete button unmounts with the row; keep focus in the menu.
    requestAnimationFrame(() => nameRef.current?.focus())
  }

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

      <div className="layout-saved">
        <p className="menu-heading">Saved layouts</p>
        <form className="layout-save-form" onSubmit={handleSave}>
          <input
            ref={nameRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Name this layout"
            aria-label="Layout name"
            maxLength={MAX_LAYOUT_NAME}
            spellCheck={false}
          />
          <button type="submit" disabled={name.trim() === ''}>
            Save
          </button>
        </form>

        {savedLayouts.length === 0 ? (
          <p className="layout-empty">Save the current charts, symbols and links to reuse them.</p>
        ) : (
          <ul className="layout-saved-list">
            {savedLayouts.map((saved) => (
              <li key={saved.id} className="layout-saved-row">
                <button
                  type="button"
                  className="layout-saved-apply"
                  onClick={() => onApplySaved(saved.id)}
                  title={`Apply ${saved.name}`}
                >
                  <span className="layout-saved-name">{saved.name}</span>
                  <span className="layout-saved-meta">{savedSummary(saved)}</span>
                </button>
                <button
                  type="button"
                  className="layout-saved-delete"
                  aria-label={`Delete ${saved.name}`}
                  title={`Delete ${saved.name}`}
                  onClick={() => deleteSaved(saved.id)}
                >
                  <Icon name="trash" size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
