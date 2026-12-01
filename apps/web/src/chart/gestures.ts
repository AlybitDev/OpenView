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
