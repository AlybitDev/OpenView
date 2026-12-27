/** Grid layouts offered by the layout picker: every count up to a 4x4 grid. */
export const LAYOUT_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16] as const

export type LayoutCount = (typeof LAYOUT_COUNTS)[number]

export interface LayoutSpec {
  count: LayoutCount
  columns: number
  rows: number
}

const SHAPES: Record<LayoutCount, readonly [number, number]> = {
  1: [1, 1],
  2: [2, 1],
  3: [2, 2],
  4: [2, 2],
  5: [3, 2],
  6: [3, 2],
  7: [3, 3],
  8: [3, 3],
  9: [3, 3],
  10: [4, 3],
  11: [4, 3],
  12: [4, 3],
  13: [4, 4],
  14: [4, 4],
  15: [4, 4],
  16: [4, 4],
}

export const LAYOUTS: readonly LayoutSpec[] = LAYOUT_COUNTS.map((count) => {
  const [columns, rows] = SHAPES[count]
  return { count, columns, rows }
})

export function layoutForCount(count: LayoutCount): LayoutSpec {
  const [columns, rows] = SHAPES[count]
  return { count, columns, rows }
}

/** Which settings are mirrored across panes. Crosshair/time links are not built yet. */
export interface LayoutSync {
  symbol: boolean
  interval: boolean
  crosshair: boolean
  time: boolean
  dateRange: boolean
}

export const DEFAULT_LAYOUT_SYNC: LayoutSync = {
  symbol: false,
  interval: false,
  crosshair: false,
  time: false,
  dateRange: false,
}

export type LayoutSyncKey = keyof LayoutSync
