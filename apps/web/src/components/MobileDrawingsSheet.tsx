import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MagnetMode } from '../chart/drawings'
import { isEditableTarget } from '../lib/dom'
import {
  TOOL_MENUS,
  allToolEntries,
  searchToolEntries,
  type ToolItem,
  type ToolMenu,
} from '../toolbox'
import type { Tool } from './DrawingLayer'
import { Icon, type IconName } from './Icon'
import './MobileDrawingsSheet.css'

interface MobileDrawingsSheetProps {
  tool: Tool
  magnet: MagnetMode
  keepDrawing: boolean
  locked: boolean
  hidden: boolean
  onClose: () => void
  onTool: (tool: Tool) => void
  onCycleMagnet: () => void
  onToggleKeep: () => void
  onToggleLock: () => void
  onToggleHidden: () => void
  onZoom: (factor: number) => void
  onClearAll: () => void
}

interface SheetCard {
  id: string
  label: string
  icon: IconName
  /** Present for tools and toggles; absent for one-shot actions. */
  active?: boolean
  danger?: boolean
  disabled?: boolean
  onSelect?: () => void
}

const TAB_LABELS: Record<string, string> = {
  tools: 'Tools',
  lines: 'Trend tools',
  fib: 'Gann & Fibonacci',
  patterns: 'Patterns',
  forecast: 'Forecasting',
  annotation: 'Text',
  shapes: 'Shapes',
}

const TABS = [
  { id: 'tools', label: TAB_LABELS.tools ?? 'Tools' },
  ...TOOL_MENUS.map((menu) => ({ id: menu.id, label: TAB_LABELS[menu.id] ?? menu.label })),
]

const TOOL_ENTRIES = allToolEntries()

/** Return focus to the top-bar trigger once the sheet has unmounted. */
function restoreToolsFocus() {
  requestAnimationFrame(() => {
    document.querySelector<HTMLButtonElement>('[data-drawing-tools]')?.focus()
  })
}

/**
 * Phone-sized drawing catalogue. The desktop rail is a column with fly-out
 * menus; a thumb needs the same tools in a bottom sheet with large cards,
 * search and horizontally scrollable groups.
 */
export function MobileDrawingsSheet({
  tool,
  magnet,
  keepDrawing,
  locked,
  hidden,
  onClose,
  onTool,
  onCycleMagnet,
  onToggleKeep,
  onToggleLock,
  onToggleHidden,
  onZoom,
  onClearAll,
}: MobileDrawingsSheetProps) {
  const [tab, setTab] = useState('tools')
  const [query, setQuery] = useState('')
  const sheetRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    // Open the sheet without focusing the search field: a phone would raise
    // the keyboard before the user asked to type.
    closeRef.current?.focus()
  }, [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
        restoreToolsFocus()
        return
      }

      // The chart listens on window for Delete/Backspace. A press aimed at the
      // sheet must not remove a drawing behind it.
      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (isEditableTarget(event.target)) return
        event.preventDefault()
        event.stopPropagation()
        return
      }

      // Undo/redo belongs to the search field when it has focus; elsewhere it
      // must not rewrite chart history behind the modal.
      const modifier = event.ctrlKey || event.metaKey
      const key = event.key.toLowerCase()
      if (modifier && (key === 'z' || key === 'y')) {
        if (isEditableTarget(event.target)) return
        event.preventDefault()
        event.stopPropagation()
        return
      }

      if (event.key !== 'Tab') return
      const sheet = sheetRef.current
      if (!sheet) return
      const focusable = Array.from(
        sheet.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
        ),
      )
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) return

      if (!sheet.contains(document.activeElement)) {
        event.preventDefault()
        first.focus()
        return
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [])

  function close() {
    onClose()
    restoreToolsFocus()
  }

  function chooseTool(next: Tool) {
    onTool(next)
    restoreToolsFocus()
  }

  function toCard(entry: { menu: ToolMenu; item: ToolItem }): SheetCard {
    const activeTool = entry.item.tool
    return {
      id: `${entry.menu.id}-${entry.item.label}`,
      label: entry.item.label,
      icon: entry.item.icon,
      active: activeTool !== undefined && activeTool === tool,
      disabled: activeTool === undefined,
      ...(activeTool ? { onSelect: () => chooseTool(activeTool) } : {}),
    }
  }

  const magnetLabel =
    magnet === 'off' ? 'Magnet off' : magnet === 'weak' ? 'Weak magnet' : 'Strong magnet'

  const actions: SheetCard[] = [
    {
      id: 'cursor',
      label: 'Cursor',
      icon: 'cursor',
      active: tool === 'cursor',
      onSelect: () => chooseTool('cursor'),
    },
    {
      id: 'select',
      label: 'Select',
      icon: 'shapes',
      active: tool === 'select',
      onSelect: () => chooseTool('select'),
    },
    {
      id: 'measure',
      label: 'Measure',
      icon: 'measure',
      active: tool === 'measure',
      onSelect: () => chooseTool('measure'),
    },
    {
      id: 'eraser',
      label: 'Eraser',
      icon: 'eraser',
      active: tool === 'eraser',
      onSelect: () => chooseTool('eraser'),
    },
    {
      id: 'keep',
      label: 'Keep drawing',
      icon: 'keep',
      active: keepDrawing,
      onSelect: onToggleKeep,
    },
    {
      id: 'hide',
      label: hidden ? 'Show drawings' : 'Hide drawings',
      icon: hidden ? 'eyeOff' : 'eye',
      active: hidden,
      onSelect: onToggleHidden,
    },
    {
      id: 'lock',
      label: locked ? 'Unlock drawings' : 'Lock all drawings',
      icon: 'lock',
      active: locked,
      onSelect: onToggleLock,
    },
    {
      id: 'magnet',
      label: magnetLabel,
      icon: 'magnet',
      active: magnet !== 'off',
      onSelect: onCycleMagnet,
    },
    {
      id: 'clear',
      label: 'Remove all',
      icon: 'trash',
      danger: true,
      onSelect: onClearAll,
    },
    {
      id: 'zoom-in',
      label: 'Zoom in',
      icon: 'zoom',
      onSelect: () => onZoom(0.7),
    },
    {
      id: 'zoom-out',
      label: 'Zoom out',
      icon: 'zoomOut',
      onSelect: () => onZoom(1.4),
    },
  ]

  const normalized = query.trim().toLowerCase()
  const searching = normalized.length > 0
  const activeTab = TABS.find((entry) => entry.id === tab)?.label ?? 'Tools'
  const tabCards =
    tab === 'tools'
      ? actions
      : TOOL_ENTRIES.filter((entry) => entry.menu.id === tab).map(toCard)
  const actionMatches = searching
    ? actions.filter((card) => card.label.toLowerCase().includes(normalized))
    : []
  const toolMatches = searching ? searchToolEntries(query).map(toCard) : []

  function renderGrid(cards: readonly SheetCard[]) {
    return (
      <div className="mobile-sheet-grid">
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            className={[
              'mobile-sheet-card',
              card.active ? 'is-active' : '',
              card.danger ? 'is-danger' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-pressed={card.active === undefined ? undefined : card.active}
            disabled={card.disabled}
            title={card.disabled ? `${card.label} — planned` : card.label}
            onClick={card.onSelect}
          >
            <Icon name={card.icon} size={24} />
            <span>{card.label}</span>
          </button>
        ))}
      </div>
    )
  }

  return createPortal(
    <>
      <button
        type="button"
        className="mobile-sheet-backdrop"
        aria-label="Close drawing tools"
        tabIndex={-1}
        onClick={close}
      />
      <div
        className="mobile-sheet"
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label="Drawing tools"
      >
        <div className="mobile-sheet-head">
          <span className="mobile-sheet-grabber" aria-hidden="true" />
          <div className="mobile-sheet-title-row">
            <h2 className="mobile-sheet-title">Drawings</h2>
            <button
              type="button"
              className="mobile-sheet-close"
              ref={closeRef}
              aria-label="Close drawing tools"
              onClick={close}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>

        <div className="mobile-sheet-search">
          <Icon name="search" size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            aria-label="Search drawing tools"
            spellCheck={false}
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="mobile-sheet-search-clear"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>

        <div className="mobile-sheet-tabs" role="tablist" aria-label="Drawing tool groups">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={tab === entry.id}
              aria-controls="drawing-sheet-grid"
              className={
                tab === entry.id ? 'mobile-sheet-tab is-active' : 'mobile-sheet-tab'
              }
              onClick={() => setTab(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <div
          className="mobile-sheet-body"
          id="drawing-sheet-grid"
          role="tabpanel"
          aria-label={searching ? 'Search results' : activeTab}
        >
          {searching ? (
            <>
              {actionMatches.length > 0 && (
                <>
                  <h3 className="mobile-sheet-section">Actions</h3>
                  {renderGrid(actionMatches)}
                </>
              )}
              {toolMatches.length > 0 && (
                <>
                  <h3 className="mobile-sheet-section">Tools</h3>
                  {renderGrid(toolMatches)}
                </>
              )}
              {actionMatches.length === 0 && toolMatches.length === 0 && (
                <p className="mobile-sheet-empty">No tools match “{query.trim()}”.</p>
              )}
            </>
          ) : (
            renderGrid(tabCards)
          )}
        </div>
      </div>
    </>,
    document.body,
  )
}
