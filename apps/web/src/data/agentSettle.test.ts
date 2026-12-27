import { describe, expect, it } from 'vitest'
import { settle } from './agentSettle'

/** A clock that only moves when something waits. */
function clock() {
  let time = 0
  return { pause: async (ms: number) => void (time += ms), now: () => time }
}

describe('settle', () => {
  it('waits for the screen before answering', async () => {
    const { pause, now } = clock()
    await expect(settle('set_range', { ok: true }, () => now() > 1000, pause, now)).resolves.toEqual({ ok: true })
    expect(now()).toBeGreaterThan(1000)
  })

  it('fails a range that history is too slow to show, and flags other changes', async () => {
    const slow = clock()
    await expect(settle('set_range', { ok: true }, () => false, slow.pause, slow.now)).rejects.toThrow('not shown')
    const other = clock()
    await expect(settle('set_layout', { ok: true }, () => false, other.pause, other.now)).resolves.toEqual({
      ok: true,
      loaded: false,
    })
  })
})
