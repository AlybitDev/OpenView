/** Pointer travel under this many pixels counts as a click, not a drag. */
export const CLICK_SLOP = 5

/**
 * True when a pointer moved far enough to be a drag. Callers pass raw pointer
 * positions, never magnet-snapped anchors: snapping can move an anchor far
 * beyond the distance the finger actually travelled.
 */
export function isDrag(start: { x: number; y: number }, current: { x: number; y: number }): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) >= CLICK_SLOP
}

/** What a canceled preview does with the work already on screen. */
export type CancelAction = 'discard' | 'keep' | 'commit'

/**
 * Decides a canceled preview's fate: a three-click channel keeps its anchors,
 * a moved gesture commits what is visible, and a motionless tap is discarded.
 * Only raw pointer travel matters; magnet can snap anchors far apart for a
 * one-pixel move, which must not turn that tap into a commit.
 */
export function cancelAction(
  channel: boolean,
  start: { x: number; y: number },
  current: { x: number; y: number },
): CancelAction {
  if (channel) return 'keep'
  return isDrag(start, current) ? 'commit' : 'discard'
}
