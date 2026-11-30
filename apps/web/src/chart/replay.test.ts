import { describe, expect, it } from 'vitest'
import {
  advanceReplay,
  followWindow,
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

describe('followWindow', () => {
  it('leaves a window that already contains the cursor alone', () => {
    expect(followWindow({ from: 100, to: 200 }, 150, 500)).toEqual({ from: 100, to: 200 })
  })

  it('shifts back when the cursor steps before the window', () => {
    expect(followWindow({ from: 100, to: 200 }, 50, 500)).toEqual({ from: 0, to: 100 })
  })

  it('shifts forward when the cursor steps past the window', () => {
    expect(followWindow({ from: 100, to: 200 }, 250, 500)).toEqual({ from: 151, to: 251 })
  })

  it('keeps the window inside a short series', () => {
    expect(followWindow({ from: 100, to: 200 }, 99, 120)).toEqual({ from: 0, to: 100 })
    expect(followWindow({ from: 0, to: 0 }, 0, 0)).toEqual({ from: 0, to: 0 })
  })

  it('preserves the width when history shrinks under the window', () => {
    expect(followWindow({ from: 320, to: 420 }, 418, 419)).toEqual({ from: 319, to: 419 })
    expect(followWindow({ from: 320, to: 420 }, 419, 420)).toEqual({ from: 320, to: 420 })
  })
})
