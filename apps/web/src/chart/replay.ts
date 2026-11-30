import type { Viewport } from './types'

/** Playback rates offered by the bar replay controls. */
export const REPLAY_SPEEDS = [0.5, 1, 2, 4] as const

export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number]

/** Time between bars at 1x. Faster rates divide this. */
export const REPLAY_FRAME_MS = 900

/** Bars of history to rewind when replay starts, leaving room to press play. */
export const REPLAY_REWIND_BARS = 80

export interface ReplayState {
  /** Index of the last visible bar in the frozen series. */
  cursor: number
  playing: boolean
  speed: ReplaySpeed
}

/**
 * Begin replaying a series of `total` bars. The cursor starts a fixed number of
 * bars back so entering replay mode immediately shows a past state with room to
 * step forward. Returns null when there is nothing to replay.
 */
export function startReplay(total: number): ReplayState | null {
  if (total < 2) return null
  return {
    cursor: Math.max(0, total - 1 - REPLAY_REWIND_BARS),
    playing: false,
    speed: 1,
  }
}

/** Manual step; a step always pauses playback. */
export function stepReplay(state: ReplayState, total: number, delta: -1 | 1): ReplayState {
  const cursor = Math.min(Math.max(state.cursor + delta, 0), Math.max(0, total - 1))
  return { ...state, cursor, playing: false }
}

/** One playback tick. Stops rather than wrapping at the newest bar. */
export function advanceReplay(state: ReplayState, total: number): ReplayState {
  if (state.cursor >= total - 1) return { ...state, playing: false }
  const cursor = state.cursor + 1
  return { ...state, cursor, playing: cursor < total - 1 }
}

export function setReplaySpeed(state: ReplayState, speed: ReplaySpeed): ReplayState {
  return { ...state, speed }
}

/** Interval between playback ticks for a rate; higher rates are quicker. */
export function replayFrameMs(speed: ReplaySpeed): number {
  return Math.round(REPLAY_FRAME_MS / speed)
}

/**
 * Keep the cursor inside a panned replay window. When stepping leaves the
 * window, the same-width window moves so the cursor sits at its right edge,
 * instead of clamping to an empty range at the start of history.
 */
export function followWindow(range: Viewport, cursor: number, total: number): Viewport {
  if (total <= 0) return { from: 0, to: 0 }

  const width = Math.max(1, Math.min(range.to - range.from, total))
  const maxFrom = Math.max(0, total - width)
  const inside = cursor >= range.from && cursor < range.to
  const origin = inside ? range.from : Math.max(0, cursor + 1 - width)
  const from = Math.min(origin, maxFrom)
  return { from, to: Math.min(total, from + width) }
}
