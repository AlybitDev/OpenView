import { describe, expect, it } from 'vitest'
import { settle } from './agentSettle'

/** A clock that only moves when something waits. */
function clock() {
  let time = 0
  return { pause: async (ms: number) => void (time += ms), now: () => time }
}

describe('settle', () => {
  it('waits for the screen before answering, and flags data that stays away', async () => {
    const quick = clock()
    await expect(settle({ ok: true }, () => quick.now() > 1000, quick.pause, quick.now)).resolves.toEqual({ ok: true })
    expect(quick.now()).toBeGreaterThan(1000)
    const slow = clock()
    await expect(settle({ ok: true }, () => false, slow.pause, slow.now)).resolves.toEqual({ ok: true, loaded: false })
  })

  it('takes a range’s own outcome over the readiness of the screen', async () => {
    const never = () => new Promise<void>(() => {})
    await expect(settle(Promise.resolve({ ok: true }), () => false, never)).resolves.toEqual({ ok: true })
    await expect(settle(Promise.reject(new Error('replaced')), () => true, never)).rejects.toThrow('replaced')
    await expect(settle(never(), () => true, async () => {})).rejects.toThrow('not shown')
  })
})
