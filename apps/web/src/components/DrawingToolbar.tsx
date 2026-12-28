import { useState, useSyncExternalStore, type ReactElement } from 'react'
import { TOOLS } from '../chart/drawing/registry'
import type { Drawing, LineStyle } from '../chart/drawing/types'
import type { ChartController } from '../chart/controller'
import { drawingStore } from '../data/drawingStore'
import { ChoiceMenu } from './ChoiceMenu'
import { LevelsMenu } from './LevelsMenu'
import { PictureButton } from './PictureButton'
import { TableEditor } from './TableEditor'
import { TemplateMenu } from './TemplateMenu'
import { DrawingTextField } from './DrawingTextField'
import { Icon } from './Icon'
import './DrawingToolbar.css'

const COLORS = ['#2962ff', '#26a69a', '#ef5350', '#ffd166', '#c77dff', '#45b7a8', '#f2a65a', '#d1d4dc']
const WIDTHS = [1, 1.5, 2.5, 4, 8, 16]
const STYLES: readonly LineStyle[] = ['solid', 'dashed', 'dotted']

type Menu = 'levels' | 'templates' | 'choices' | 'table'

interface DrawingToolbarProps {
  drawing: Drawing
  controller: ChartController
}

/** Floating settings for the selected drawing. */
export function DrawingToolbar({ drawing, controller }: DrawingToolbarProps): ReactElement {
  const tool = TOOLS[drawing.kind]
  const nextWidth = WIDTHS[(WIDTHS.indexOf(drawing.width) + 1) % WIDTHS.length] ?? 1.5
  const nextStyle = STYLES[(STYLES.indexOf(drawing.style) + 1) % STYLES.length] ?? 'solid'
  const saved = useSyncExternalStore(drawingStore.subscribe, drawingStore.isSaved)
  const [menu, setMenu] = useState<Menu | null>(null)
  const hasChoices = tool.choices !== undefined || drawing.kind === 'emoji'
  const menuButton = (id: Menu, label: string) => (
    <button type="button" aria-expanded={menu === id} onClick={() => setMenu(menu === id ? null : id)}>
      {label}
    </button>
  )

  return (
    <>
      <div className="drawing-toolbar" role="toolbar" aria-label={`${tool.label} settings`}>
        <span className="drawing-toolbar-name">{tool.label}</span>
      {!saved && (
        <span className="drawing-toolbar-name is-down" role="alert">
          Not saved
        </span>
      )}
        <div className="drawing-swatches" role="group" aria-label="Colour">
          {COLORS.map((color) => (
            <button
              key={color}
              type="button"
              style={{ background: color }}
              aria-label={`Colour ${color}`}
              aria-pressed={drawing.color === color}
              onClick={() => controller.patchSelected({ color })}
            />
          ))}
        </div>
        <button type="button" title="Line width" onClick={() => controller.patchSelected({ width: nextWidth })}>
          {drawing.width}px
        </button>
        <button type="button" title="Line style" onClick={() => controller.patchSelected({ style: nextStyle })}>
          {drawing.style === 'solid' ? '───' : drawing.style === 'dashed' ? '– – –' : '· · ·'}
        </button>
        {tool.text !== undefined && !tool.multiline && !tool.choices && (
          <DrawingTextField key={drawing.id} text={drawing.text ?? ''} controller={controller} />
        )}
        {hasChoices && menuButton('choices', 'Choose')}
      {tool.multiline && menuButton('table', 'Edit')}
      {drawing.kind === 'image' && <PictureButton key={drawing.id} drawing={drawing} controller={controller} />}
      {tool.levels && menuButton('levels', 'Levels')}
        {menuButton('templates', 'Template')}
        <button
          type="button"
          title={drawing.locked ? 'Unlock' : 'Lock'}
          aria-pressed={drawing.locked === true}
          onClick={() => controller.patchSelected({ locked: !drawing.locked })}
        >
          <Icon name="lock" size={15} />
        </button>
        <button type="button" title="Duplicate (Ctrl+C, Ctrl+V)" onClick={() => controller.cloneSelected()}>
          <Icon name="layers" size={15} />
        </button>
        <button type="button" title="Delete (Del)" disabled={drawing.locked} onClick={() => controller.removeSelected()}>
          <Icon name="trash" size={15} />
        </button>
      </div>
      {menu === 'choices' && hasChoices && <ChoiceMenu key={drawing.id} drawing={drawing} controller={controller} />}
      {menu === 'table' && tool.multiline && <TableEditor key={drawing.id} drawing={drawing} controller={controller} />}
      {menu === 'levels' && tool.levels && <LevelsMenu key={drawing.id} drawing={drawing} controller={controller} />}
      {menu === 'templates' && <TemplateMenu key={drawing.id} drawing={drawing} controller={controller} />}
    </>
  )
}
