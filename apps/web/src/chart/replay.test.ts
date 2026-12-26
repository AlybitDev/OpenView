import { describe, expect, it } from 'vitest'
import {
  advanceReplay,
  REPLAY_FRAME_MS,
  REPLAY_REWIND_BARS,
  replayFrameMs,
  setReplaySpeed,
  startReplay,
  stepReplay,
} from './replay.ts'

describe('startReplay', () => {
  it('rewinds a fixed number of bars and pauses', () => {
    expect(startReplay(500)).toEqual({
      cursor: 500 - 1 - REPLAY_REWIND_BARS,
      playing: false,
      speed: 1,
    })
  })

  it('never starts before the first bar', () => {
    expect(startReplay(10)?.cursor).toBe(0)
    expect(startReplay(2)?.cursor).toBe(0)
  })

  it('refuses series with nothing to replay', () => {
    expect(startReplay(1)).toBeNull()
    expect(startReplay(0)).toBeNull()
  })
})

describe('stepReplay', () => {
  const base = { cursor: 5, playing: true, speed: 1 as const }

  it('moves one bar and pauses playback', () => {
    expect(stepReplay(base, 20, 1)).toEqual({ cursor: 6, playing: false, speed: 1 })
    expect(stepReplay(base, 20, -1)).toEqual({ cursor: 4, playing: false, speed: 1 })
  })

  it('clamps at both ends', () => {
    expect(stepReplay({ ...base, cursor: 0 }, 20, -1).cursor).toBe(0)
    expect(stepReplay({ ...base, cursor: 19 }, 20, 1).cursor).toBe(19)
  })
})

describe('advanceReplay', () => {
  it('walks forward while playing', () => {
    expect(advanceReplay({ cursor: 3, playing: true, speed: 1 }, 20)).toEqual({
      cursor: 4,
      playing: true,
      speed: 1,
    })
  })

  it('stops on the newest bar instead of wrapping', () => {
    expect(advanceReplay({ cursor: 19, playing: true, speed: 1 }, 20)).toEqual({
      cursor: 19,
      playing: false,
      speed: 1,
    })
    expect(advanceReplay({ cursor: 18, playing: true, speed: 1 }, 20)).toMatchObject({
      cursor: 19,
      playing: false,
    })
  })
})

describe('speed', () => {
  it('changes the rate without touching the cursor', () => {
    expect(setReplaySpeed({ cursor: 4, playing: true, speed: 1 }, 4)).toEqual({
      cursor: 4,
      playing: true,
      speed: 4,
    })
  })

  it('turns rates into frame delays', () => {
    expect(replayFrameMs(1)).toBe(REPLAY_FRAME_MS)
    expect(replayFrameMs(0.5)).toBe(REPLAY_FRAME_MS * 2)
    expect(replayFrameMs(4)).toBe(REPLAY_FRAME_MS / 4)
  })
})
