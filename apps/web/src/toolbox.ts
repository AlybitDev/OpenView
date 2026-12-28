import type { IconName } from './components/Icon'
import type { Tool } from './chart/controller'

/** The drawing catalogue, grouped the way the rail menu presents it. */
export interface ToolItem {
  label: string
  icon: IconName
  shortcut?: string
  tool: Tool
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
          { label: 'Info line', icon: 'measure', tool: 'info-line' },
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
          { label: 'Modified Schiff pitchfork', icon: 'pitchfork', tool: 'modified-schiff-pitchfork' },
          { label: 'Inside pitchfork', icon: 'pitchfork', tool: 'inside-pitchfork' },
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
          { label: 'Trend-based fib extension', icon: 'fib', tool: 'fib-extension' },
          { label: 'Fib channel', icon: 'fib', tool: 'fib-channel' },
          { label: 'Fib time zone', icon: 'fib', tool: 'fib-time-zone' },
          { label: 'Fib speed resistance fan', icon: 'forecast', tool: 'fib-fan' },
          { label: 'Trend-based fib time', icon: 'clock', tool: 'fib-time' },
          { label: 'Fib circles', icon: 'target', tool: 'fib-circles' },
          { label: 'Fib spiral', icon: 'target', tool: 'fib-spiral' },
          { label: 'Fib speed resistance arcs', icon: 'target', tool: 'fib-arcs' },
          { label: 'Fib wedge', icon: 'shapes', tool: 'fib-wedge' },
          { label: 'Pitchfan', icon: 'patterns', tool: 'pitchfan' },
        ],
      },
      {
        title: 'Gann',
        items: [
          { label: 'Gann box', icon: 'layout', tool: 'gann-box' },
          { label: 'Gann square fixed', icon: 'layout', tool: 'gann-square-fixed' },
          { label: 'Gann square', icon: 'layout', tool: 'gann-square' },
          { label: 'Gann fan', icon: 'patterns', tool: 'gann-fan' },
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
          { label: 'XABCD pattern', icon: 'patterns', tool: 'xabcd' },
          { label: 'Cypher pattern', icon: 'patterns', tool: 'cypher' },
          { label: 'Head and shoulders', icon: 'patterns', tool: 'head-shoulders' },
          { label: 'ABCD pattern', icon: 'patterns', tool: 'abcd' },
          { label: 'Triangle pattern', icon: 'shapes', tool: 'triangle-pattern' },
          { label: 'Three drives pattern', icon: 'patterns', tool: 'three-drives' },
        ],
      },
      {
        title: 'Elliott waves',
        items: [
          { label: 'Elliott impulse wave (1-2-3-4-5)', icon: 'patterns', tool: 'elliott-impulse' },
          { label: 'Elliott correction wave (A-B-C)', icon: 'patterns', tool: 'elliott-correction' },
          { label: 'Elliott triangle wave (A-B-C-D-E)', icon: 'patterns', tool: 'elliott-triangle' },
          { label: 'Elliott double combo wave (W-X-Y)', icon: 'patterns', tool: 'elliott-double' },
          { label: 'Elliott triple combo wave (W-X-Y-X-Z)', icon: 'patterns', tool: 'elliott-triple' },
        ],
      },
      {
        title: 'Cycles',
        items: [
          { label: 'Cyclic lines', icon: 'fib', tool: 'cyclic-lines' },
          { label: 'Time cycles', icon: 'clock', tool: 'time-cycles' },
          { label: 'Sine line', icon: 'patterns', tool: 'sine-line' },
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
          { label: 'Long position', icon: 'shapes', tool: 'long-position' },
          { label: 'Short position', icon: 'shapes', tool: 'short-position' },
          { label: 'Position forecast', icon: 'forecast', tool: 'forecast' },
          { label: 'Bars pattern', icon: 'candle', tool: 'bars-pattern' },
          { label: 'Ghost feed', icon: 'candle', tool: 'ghost-feed' },
          { label: 'Sector', icon: 'target', tool: 'sector' },
        ],
      },
      {
        title: 'Volume-based',
        items: [
          { label: 'Anchored VWAP', icon: 'indicator', tool: 'anchored-vwap' },
          { label: 'Fixed range volume profile', icon: 'indicator', tool: 'fixed-volume-profile' },
          { label: 'Anchored volume profile', icon: 'indicator', tool: 'anchored-volume-profile' },
        ],
      },
      {
        title: 'Measurers',
        items: [
          { label: 'Price range', icon: 'measure', tool: 'price-range' },
          { label: 'Date range', icon: 'measure', tool: 'date-range' },
          { label: 'Date and price range', icon: 'measure', tool: 'date-price-range' },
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
          { label: 'Text', icon: 'text', tool: 'text' },
          { label: 'Anchored text', icon: 'text', tool: 'anchored-text' },
          { label: 'Note', icon: 'note', tool: 'note' },
          { label: 'Price note', icon: 'note', tool: 'price-note' },
          { label: 'Pin', icon: 'target', tool: 'pin' },
          { label: 'Callout', icon: 'chat', tool: 'callout' },
          { label: 'Comment', icon: 'chat', tool: 'comment' },
          { label: 'Price label', icon: 'note', tool: 'price-label' },
          { label: 'Signpost', icon: 'note', tool: 'signpost' },
          { label: 'Flag mark', icon: 'forecast', tool: 'flag' },
          { label: 'Table', icon: 'note', tool: 'table' },
          { label: 'Image', icon: 'camera', tool: 'image' },
        ],
      },
      {
        title: 'Stickers',
        items: [
          { label: 'Emoji', icon: 'heart', tool: 'emoji' },
          { label: 'Sticker', icon: 'note', tool: 'sticker' },
          { label: 'Icon', icon: 'target', tool: 'icon' },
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
          { label: 'Brush', icon: 'brush', tool: 'brush' },
          { label: 'Highlighter', icon: 'brush', tool: 'highlighter' },
        ],
      },
      {
        title: 'Arrows',
        items: [
          { label: 'Arrow marker', icon: 'arrows', tool: 'arrow-marker' },
          { label: 'Arrow', icon: 'arrows', tool: 'arrow' },
          { label: 'Arrow mark up', icon: 'forecast', tool: 'arrow-up' },
          { label: 'Arrow mark down', icon: 'forecast', tool: 'arrow-down' },
        ],
      },
      {
        title: 'Shapes',
        items: [
          { label: 'Rectangle', icon: 'shapes', shortcut: 'Alt + Shift + R', tool: 'rectangle' },
          { label: 'Rotated rectangle', icon: 'shapes', tool: 'rotated-rectangle' },
          { label: 'Path', icon: 'patterns', tool: 'path' },
          { label: 'Circle', icon: 'target', tool: 'circle' },
          { label: 'Ellipse', icon: 'target', tool: 'ellipse' },
          { label: 'Polyline', icon: 'patterns', tool: 'polyline' },
          { label: 'Triangle', icon: 'shapes', tool: 'triangle' },
          { label: 'Arc', icon: 'forecast', tool: 'arc' },
          { label: 'Curve', icon: 'patterns', tool: 'curve' },
          { label: 'Double curve', icon: 'patterns', tool: 'double-curve' },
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

/** Every tool in the catalogue. */
export function implementedTools(): Tool[] {
  return allToolItems().map((item) => item.tool)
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

/** The tool bound to a shortcut. */
export function toolForShortcut(event: ShortcutEvent): Tool | null {
  for (const item of allToolItems()) {
    if (item.shortcut && matchesShortcut(item.shortcut, event)) return item.tool
  }
  return null
}

