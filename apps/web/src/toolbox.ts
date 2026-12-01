import type { IconName } from './components/Icon'
import type { Tool } from './components/DrawingLayer'

/**
 * The drawing catalogue, grouped the way the rail menu presents it. Items
 * without a `tool` are on the README roadmap: they render disabled so the gap
 * is visible in the product, not just in the docs.
 */
export interface ToolItem {
  label: string
  icon: IconName
  shortcut?: string
  tool?: Tool
}

export interface ToolSection {
  title: string
  items: ToolItem[]
}

export interface ToolMenu {
  id: string
  label: string
  icon: IconName
  sections: ToolSection[]
}

export const TOOL_MENUS: readonly ToolMenu[] = [
  {
    id: 'lines',
    label: 'Trend tools',
    icon: 'trendline',
    sections: [
      {
        title: 'Lines',
        items: [
          { label: 'Trendline', icon: 'trendline', shortcut: 'Alt + T', tool: 'trendline' },
          { label: 'Ray', icon: 'trendline', tool: 'ray' },
          { label: 'Info line', icon: 'measure' },
          { label: 'Extended line', icon: 'trendline', tool: 'extended' },
          { label: 'Trend angle', icon: 'measure', tool: 'angle' },
          { label: 'Horizontal line', icon: 'fib', shortcut: 'Alt + H', tool: 'horizontal' },
          { label: 'Horizontal ray', icon: 'forecast', shortcut: 'Alt + J', tool: 'horizontal-ray' },
          { label: 'Vertical line', icon: 'fib', shortcut: 'Alt + V', tool: 'vertical' },
          { label: 'Crossline', icon: 'plus', shortcut: 'Alt + C', tool: 'crossline' },
        ],
      },
      {
        title: 'Channels',
        items: [
          { label: 'Parallel channel', icon: 'channel', tool: 'parallel-channel' },
          { label: 'Regression trend', icon: 'patterns', tool: 'regression-trend' },
          { label: 'Flat top/bottom', icon: 'flatTopBottom', tool: 'flat-top-bottom' },
          { label: 'Disjoint channel', icon: 'channel', tool: 'disjoint-channel' },
        ],
      },
      {
        title: 'Pitchforks',
        items: [
          { label: 'Pitchfork', icon: 'pitchfork', tool: 'pitchfork' },
          { label: 'Schiff pitchfork', icon: 'pitchfork', tool: 'schiff-pitchfork' },
          { label: 'Modified Schiff pitchfork', icon: 'pitchfork' },
          { label: 'Inside pitchfork', icon: 'pitchfork' },
        ],
      },
    ],
  },
  {
    id: 'fib',
    label: 'Gann and Fibonacci tools',
    icon: 'fib',
    sections: [
      {
        title: 'Fibonacci',
        items: [
          { label: 'Fib retracement', icon: 'fib', shortcut: 'Alt + F', tool: 'fibonacci' },
          { label: 'Trend-based fib extension', icon: 'fib' },
          { label: 'Fib channel', icon: 'fib' },
          { label: 'Fib time zone', icon: 'fib' },
          { label: 'Fib speed resistance fan', icon: 'forecast' },
          { label: 'Trend-based fib time', icon: 'clock' },
          { label: 'Fib circles', icon: 'target' },
          { label: 'Fib spiral', icon: 'target' },
          { label: 'Fib speed resistance arcs', icon: 'target' },
          { label: 'Fib wedge', icon: 'shapes' },
          { label: 'Pitchfan', icon: 'patterns' },
        ],
      },
      {
        title: 'Gann',
        items: [
          { label: 'Gann box', icon: 'layout' },
          { label: 'Gann square fixed', icon: 'layout' },
          { label: 'Gann square', icon: 'layout' },
          { label: 'Gann fan', icon: 'patterns' },
        ],
      },
    ],
  },
  {
    id: 'patterns',
    label: 'Patterns',
    icon: 'patterns',
    sections: [
      {
        title: 'Chart patterns',
        items: [
          { label: 'XABCD pattern', icon: 'patterns' },
          { label: 'Cypher pattern', icon: 'patterns' },
          { label: 'Head and shoulders', icon: 'patterns' },
          { label: 'ABCD pattern', icon: 'patterns' },
          { label: 'Triangle pattern', icon: 'shapes' },
          { label: 'Three drives pattern', icon: 'patterns' },
        ],
      },
      {
        title: 'Elliott waves',
        items: [
          { label: 'Elliott impulse wave (1-2-3-4-5)', icon: 'patterns' },
          { label: 'Elliott correction wave (A-B-C)', icon: 'patterns' },
          { label: 'Elliott triangle wave (A-B-C-D-E)', icon: 'patterns' },
          { label: 'Elliott double combo wave (W-X-Y)', icon: 'patterns' },
          { label: 'Elliott triple combo wave (W-X-Y-X-Z)', icon: 'patterns' },
        ],
      },
      {
        title: 'Cycles',
        items: [
          { label: 'Cyclic lines', icon: 'fib' },
          { label: 'Time cycles', icon: 'clock' },
          { label: 'Sine line', icon: 'patterns' },
        ],
      },
    ],
  },
  {
    id: 'forecast',
    label: 'Forecasting and measurement tools',
    icon: 'forecast',
    sections: [
      {
        title: 'Forecasting',
        items: [
          { label: 'Long position', icon: 'shapes' },
          { label: 'Short position', icon: 'shapes' },
          { label: 'Position forecast', icon: 'forecast' },
          { label: 'Bars pattern', icon: 'candle' },
          { label: 'Ghost feed', icon: 'candle' },
          { label: 'Sector', icon: 'target' },
        ],
      },
      {
        title: 'Volume-based',
        items: [
          { label: 'Anchored VWAP', icon: 'indicator' },
          { label: 'Fixed range volume profile', icon: 'indicator' },
          { label: 'Anchored volume profile', icon: 'indicator' },
        ],
      },
      {
        title: 'Measurers',
        items: [
          { label: 'Price range', icon: 'measure' },
          { label: 'Date range', icon: 'measure' },
          { label: 'Date and price range', icon: 'measure' },
        ],
      },
    ],
  },
  {
    id: 'annotation',
    label: 'Text and notes',
    icon: 'text',
    sections: [
      {
        title: 'Text and notes',
        items: [
          { label: 'Text', icon: 'text' },
          { label: 'Anchored text', icon: 'text' },
          { label: 'Note', icon: 'note' },
          { label: 'Price note', icon: 'note' },
          { label: 'Pin', icon: 'target' },
          { label: 'Table', icon: 'layout' },
          { label: 'Callout', icon: 'chat' },
          { label: 'Comment', icon: 'chat' },
          { label: 'Price label', icon: 'note' },
          { label: 'Signpost', icon: 'note' },
          { label: 'Flag mark', icon: 'forecast' },
        ],
      },
      {
        title: 'Content',
        items: [
          { label: 'Image', icon: 'image' },
          { label: 'Post', icon: 'chat' },
          { label: 'Idea', icon: 'help' },
        ],
      },
    ],
  },
  {
    id: 'shapes',
    label: 'Geometric shapes',
    icon: 'shapes',
    sections: [
      {
        title: 'Brushes',
        items: [
          { label: 'Brush', icon: 'brush' },
          { label: 'Highlighter', icon: 'brush' },
        ],
      },
      {
        title: 'Arrows',
        items: [
          { label: 'Arrow marker', icon: 'arrows' },
          { label: 'Arrow', icon: 'arrows' },
          { label: 'Arrow mark up', icon: 'forecast' },
          { label: 'Arrow mark down', icon: 'forecast' },
        ],
      },
      {
        title: 'Shapes',
        items: [
          { label: 'Rectangle', icon: 'shapes', shortcut: 'Alt + Shift + R', tool: 'rectangle' },
          { label: 'Rotated rectangle', icon: 'shapes' },
          { label: 'Path', icon: 'patterns' },
          { label: 'Circle', icon: 'target' },
          { label: 'Ellipse', icon: 'target' },
          { label: 'Polyline', icon: 'patterns' },
          { label: 'Triangle', icon: 'shapes' },
          { label: 'Arc', icon: 'forecast' },
          { label: 'Curve', icon: 'patterns' },
          { label: 'Double curve', icon: 'patterns' },
        ],
      },
    ],
  },
]

/** Items everywhere in the catalogue, in menu/section order. */
export function allToolItems(): ToolItem[] {
  return TOOL_MENUS.flatMap((menu) => menu.sections.flatMap((section) => section.items))
}

export interface ToolEntry {
  menu: ToolMenu
  item: ToolItem
}

/** Every catalogue item with its owning menu, in menu/section order. */
export function allToolEntries(): ToolEntry[] {
  return TOOL_MENUS.flatMap((menu) =>
    menu.sections.flatMap((section) => section.items.map((item) => ({ menu, item }))),
  )
}

/** Entries whose label contains `query`, case-insensitively. Empty query = none. */
export function searchToolEntries(query: string): ToolEntry[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return []
  return allToolEntries().filter((entry) => entry.item.label.toLowerCase().includes(normalized))
}

/** Toolbar labels for the tools that exist today, used by tests and tooltips. */
export function implementedTools(): Tool[] {
  return allToolItems().flatMap((item) => (item.tool === undefined ? [] : [item.tool]))
}

export interface ShortcutEvent {
  altKey: boolean
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  key: string
}

/**
 * Matches our `Alt + Shift + R` notation against a keyboard event. Modifiers
 * must match exactly, so Alt+T does not fire while the user is typing a symbol.
 */
export function matchesShortcut(shortcut: string, event: ShortcutEvent): boolean {
  const parts = shortcut.split('+').map((part) => part.trim().toLowerCase())
  const key = parts[parts.length - 1]
  if (!key) return false

  return (
    event.key.toLowerCase() === key &&
    event.altKey === parts.includes('alt') &&
    event.shiftKey === parts.includes('shift') &&
    event.ctrlKey === parts.includes('ctrl') &&
    event.metaKey === parts.includes('meta')
  )
}

/** The tool bound to a shortcut, if that tool exists yet. */
export function toolForShortcut(event: ShortcutEvent): Tool | null {
  for (const item of allToolItems()) {
    if (item.tool && item.shortcut && matchesShortcut(item.shortcut, event)) return item.tool
  }
  return null
}

