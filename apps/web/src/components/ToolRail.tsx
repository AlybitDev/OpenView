import { useEffect, useRef, useState } from 'react'
import type { MagnetMode } from '../chart/drawings'
import { TOOL_MENUS, type ToolItem, type ToolMenu } from '../toolbox'
import type { Tool } from './DrawingLayer'
import { Icon, type IconName } from './Icon'
import './ToolRail.css'

interface ToolRailProps {
  tool: Tool
  magnet: MagnetMode
  keepDrawing: boolean
  locked: boolean
  hidden: boolean
  /** Mobile drawer state; ignored on wide screens. */
  open: boolean
  onClose: () => void
  onTool: (tool: Tool) => void
  onCycleMagnet: () => void
  onToggleKeep: () => void
  onToggleLock: () => void
  onToggleHidden: () => void
  onZoom: (factor: number) => void
  onClearAll: () => void
}

interface RailAction {
  id: string
  icon: IconName
  label: string
}

const ACTION_ITEMS: readonly RailAction[] = [
  { id: 'heart', icon: 'heart', label: 'Ideas (planned)' },
]

/** Left tool rail with the grouped drawing menu it opens. */
export function ToolRail({
  tool,
  magnet,
  keepDrawing,
  locked,
  hidden,
  open,
  onClose,
  onTool,
  onCycleMagnet,
  onToggleKeep,
  onToggleLock,
  onToggleHidden,
  onZoom,
  onClearAll,
}: ToolRailProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const activeMenu = TOOL_MENUS.find((menu) => menu.id === openMenu) ?? null
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  useEffect(() => {
    if (!openMenu) return
    menuRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([aria-disabled="true"])')
      ?.focus()
  }, [openMenu])

  // Escape must close the menu wherever focus is, and must not also reach the
  // window-level drawing handler that cancels the active tool. A capture-phase
  // listener on the document runs first.
  useEffect(() => {
    if (!openMenu) return

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      const closing = openMenu
      setOpenMenu(null)
      if (closing) triggerRefs.current[closing]?.focus()
    }

    document.addEventListener('keydown', handleEscape, true)
    return () => document.removeEventListener('keydown', handleEscape, true)
  }, [openMenu])

  function closeMenu() {
    const closing = openMenu
    setOpenMenu(null)
    if (closing) triggerRefs.current[closing]?.focus()
  }

  function closeDrawer() {
    setOpenMenu(null)
    onClose()
    document.querySelector<HTMLButtonElement>('[data-drawing-tools]')?.focus()
  }

  // Escape closes the drawer when no drawing submenu is open; the submenu's
  // capture listener handles that case first and stops propagation.
  useEffect(() => {
    if (!open) return

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      // Above the phone breakpoint the drawer is not shown, so Escape belongs
      // to the chart's own handler.
      if (!window.matchMedia('(max-width: 760px)').matches) return
      // Do not let the same Escape reset the active tool via DrawingLayer.
      event.preventDefault()
      event.stopPropagation()
      setOpenMenu(null)
      onClose()
      document.querySelector<HTMLButtonElement>('[data-drawing-tools]')?.focus()
    }

    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [open, onClose])

  function choose(item: ToolItem) {
    if (!item.tool) return
    onTool(item.tool)
    // Only the narrow-screen drawer hides the rail; above it, focus returns to
    // the submenu trigger like any other menu selection.
    if (open && window.matchMedia('(max-width: 760px)').matches) {
      setOpenMenu(null)
      document.querySelector<HTMLButtonElement>('[data-drawing-tools]')?.focus()
    } else {
      closeMenu()
    }
  }

  /** Cursor and Select are direct buttons, not submenu items. */
  function selectDirect(next: Tool) {
    onTool(next)
    setOpenMenu(null)
    if (window.matchMedia('(max-width: 760px)').matches) {
      document.querySelector<HTMLButtonElement>('[data-drawing-tools]')?.focus()
    }
  }

  function handleMenuKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return

    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not([aria-disabled="true"])',
      ) ?? [],
    )
    if (items.length === 0) return

    event.preventDefault()
    const current = items.findIndex((item) => item === document.activeElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(current + step + items.length) % items.length]?.focus()
  }

  return (
    <>
      {open && (
        <button
          type="button"
          className="rail-backdrop"
          aria-label="Close drawing tools"
          onClick={closeDrawer}
        />
      )}
      <nav
        className={open ? 'tool-rail is-open' : 'tool-rail'}
        aria-label="Drawing tools"
      >
        <div className="rail-buttons">
          <button
            type="button"
            className="rail-button rail-close"
            title="Close tools"
            aria-label="Close drawing tools"
            onClick={closeDrawer}
          >
            <Icon name="close" size={18} />
          </button>
          <button
          type="button"
          className={tool === 'cursor' ? 'rail-button is-active' : 'rail-button'}
          title="Cursor — pan and crosshair"
          aria-pressed={tool === 'cursor'}
          onClick={() => selectDirect('cursor')}
        >
          <Icon name="cursor" size={21} />
        </button>
        <button
          type="button"
          className={tool === 'select' ? 'rail-button is-active' : 'rail-button'}
          title="Select — click a drawing to select, drag to move"
          aria-pressed={tool === 'select'}
          onClick={() => selectDirect('select')}
        >
          <Icon name="shapes" size={21} />
        </button>
        <button
          type="button"
          className={tool === 'measure' ? 'rail-button is-active' : 'rail-button'}
          title="Measure — drag between two points for price, percent and bars"
          aria-pressed={tool === 'measure'}
          onClick={() => selectDirect('measure')}
        >
          <Icon name="measure" size={21} />
        </button>
        <button
          type="button"
          className={tool === 'eraser' ? 'rail-button is-active' : 'rail-button'}
          title="Eraser — click or drag over drawings to remove them"
          aria-pressed={tool === 'eraser'}
          onClick={() => selectDirect('eraser')}
        >
          <Icon name="eraser" size={21} />
        </button>

        <span className="rail-divider" aria-hidden="true" />

        {TOOL_MENUS.filter((menu) => menu.id !== 'shapes').map((menu) => (
          <button
            key={menu.id}
            type="button"
            ref={(element) => {
              triggerRefs.current[menu.id] = element
            }}
            className={
              openMenu === menu.id || menuHasTool(menu, tool) ? 'rail-button is-active' : 'rail-button'
            }
            title={menu.label}
            aria-haspopup="menu"
            aria-expanded={openMenu === menu.id}
            onClick={() => setOpenMenu((current) => (current === menu.id ? null : menu.id))}
          >
            <Icon name={menu.icon} size={21} />
          </button>
        ))}

        {ACTION_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className="rail-button"
            title={item.label}
            aria-disabled="true"
          >
            <Icon name={item.icon} size={21} />
          </button>
        ))}

        <span className="rail-divider" aria-hidden="true" />

        <button
          type="button"
          ref={(element) => {
            triggerRefs.current.shapes = element
          }}
          className={openMenu === 'shapes' ? 'rail-button is-active' : 'rail-button'}
          title="Geometric shapes"
          aria-haspopup="menu"
          aria-expanded={openMenu === 'shapes'}
          onClick={() => setOpenMenu((current) => (current === 'shapes' ? null : 'shapes'))}
        >
          <Icon name="pencil" size={21} />
        </button>
        <button
          type="button"
          className="rail-button"
          title="Zoom in"
          aria-label="Zoom in"
          onClick={() => onZoom(0.7)}
        >
          <Icon name="zoom" size={21} />
        </button>
        <button
          type="button"
          className="rail-button"
          title="Zoom out"
          aria-label="Zoom out"
          onClick={() => onZoom(1.4)}
        >
          <Icon name="zoomOut" size={21} />
        </button>
        <button
          type="button"
          className={magnet !== 'off' ? 'rail-button is-active' : 'rail-button'}
          title={
            magnet === 'off'
              ? 'Magnet off — click for weak'
              : magnet === 'weak'
                ? 'Magnet weak — click for strong'
                : 'Magnet strong — click to turn off'
          }
          aria-label={`Magnet ${magnet}`}
          aria-pressed={magnet !== 'off'}
          onClick={onCycleMagnet}
        >
          <Icon name="magnet" size={21} />
        </button>
        <button
          type="button"
          className={keepDrawing ? 'rail-button is-active' : 'rail-button'}
          title={
            keepDrawing
              ? 'Keep drawing on — the tool stays active after each shape'
              : 'Keep drawing off — return to the cursor after each shape'
          }
          aria-pressed={keepDrawing}
          onClick={onToggleKeep}
        >
          <Icon name="keep" size={21} />
        </button>
        <button
          type="button"
          className={locked ? 'rail-button is-active' : 'rail-button'}
          title={locked ? 'Unlock drawings' : 'Lock all drawings'}
          aria-pressed={locked}
          onClick={onToggleLock}
        >
          <Icon name="lock" size={21} />
        </button>
        <button
          type="button"
          className={hidden ? 'rail-button is-active' : 'rail-button'}
          title={hidden ? 'Show drawings' : 'Hide all drawings'}
          aria-pressed={hidden}
          onClick={onToggleHidden}
        >
          <Icon name={hidden ? 'eyeOff' : 'eye'} size={21} />
        </button>
      </div>

      <div className="rail-bottom">
        <button
          type="button"
          className="rail-button is-danger"
          title="Remove all drawings"
          onClick={onClearAll}
        >
          <Icon name="trash" size={21} />
        </button>
      </div>

      {activeMenu && (
        <div
          className="tool-menu"
          role="menu"
          aria-label={activeMenu.label}
          ref={menuRef}
          onKeyDown={handleMenuKeyDown}
        >
          <header className="tool-menu-head">
            <span>{activeMenu.label}</span>
            <button
              type="button"
              className="tool-menu-close"
              aria-label="Close drawing menu"
              onClick={closeMenu}
            >
              <Icon name="close" size={16} />
            </button>
          </header>

          <div className="tool-menu-body">
            {activeMenu.sections.map((section) => (
              <section key={section.title} className="tool-section">
                <h2 className="tool-section-title">{section.title}</h2>
                {section.items.map((item) => {
                  const usable = item.tool !== undefined
                  return (
                    <button
                      key={item.label}
                      type="button"
                      role="menuitem"
                      className={[
                        'tool-row',
                        item.tool && item.tool === tool ? 'is-current' : '',
                        usable ? '' : 'is-planned',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-disabled={usable ? undefined : true}
                      title={usable ? item.label : `${item.label} — planned`}
                      onClick={() => choose(item)}
                    >
                      <Icon name={item.icon} size={18} />
                      <span className="tool-row-label">{item.label}</span>
                      {item.shortcut && <kbd>{item.shortcut}</kbd>}
                    </button>
                  )
                })}
              </section>
            ))}
          </div>
        </div>
      )}
    </nav>
    </>
  )
}

function menuHasTool(menu: ToolMenu, tool: Tool): boolean {
  return menu.sections.some((section) => section.items.some((item) => item.tool === tool))
}
