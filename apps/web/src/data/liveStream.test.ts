import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { subscribeLive } from './liveStream'

class FakeSource {
  static all: FakeSource[] = []
  onopen?: () => void
  onerror?: () => void
  onmessage?: (event: { data: string }) => void
  closed = false
  readonly url: string
  constructor(url: string) {
    this.url = url
    FakeSource.all.push(this)
  }
  addEventListener(): void {}
  close(): void {
    this.closed = true
  }
}

const listener = () => ({ onCandle: vi.fn(), onResync: vi.fn(), onStatus: vi.fn() })
const flush = () => Promise.resolve()
const candle = { time: 1, open: 1, high: 1, low: 1, close: 1, volume: 1 }

beforeEach(() => vi.stubGlobal('EventSource', FakeSource))
afterEach(() => {
  FakeSource.all = []
  vi.unstubAllGlobals()
})

describe('subscribeLive', () => {
  it('shares one connection between charts and routes each candle', async () => {
    const btc = listener()
    const eth = listener()
    const stop = [subscribeLive('BTCUSDT', '1h', btc), subscribeLive('ETHUSDT', '1h', eth)]
    await flush()

    expect(FakeSource.all.map((source) => source.url)).toEqual(['/api/stream?streams=BTCUSDT%3A1h,ETHUSDT%3A1h'])
    FakeSource.all[0]?.onmessage?.({ data: JSON.stringify({ key: 'ETHUSDT:1h', candle }) })
    expect(eth.onCandle).toHaveBeenCalledWith(candle)
    expect(btc.onCandle).not.toHaveBeenCalled()

    for (const unsubscribe of stop) unsubscribe?.()
    await flush()
    expect(FakeSource.all[0]?.closed).toBe(true)
  })

  it('keeps the old connection until the new one is open, and resyncs after a gap', async () => {
    const btc = listener()
    const stop = [subscribeLive('BTCUSDT', '1h', btc)]
    await flush()
    FakeSource.all[0]?.onopen?.()

    stop.push(subscribeLive('ETHUSDT', '1h', listener()))
    await flush()
    expect(FakeSource.all[0]?.closed).toBe(false)
    FakeSource.all[1]?.onopen?.()
    expect(FakeSource.all[0]?.closed).toBe(true)
    expect(btc.onResync).not.toHaveBeenCalled()

    FakeSource.all[1]?.onerror?.()
    FakeSource.all[1]?.onopen?.()
    expect(btc.onResync).toHaveBeenCalledTimes(1)

    for (const unsubscribe of stop) unsubscribe?.()
    await flush()
  })

  it('stays live when only the replacement fails, and notices a gap during a swap', async () => {
    const btc = listener()
    const stop = [subscribeLive('BTCUSDT', '1h', btc)]
    await flush()
    FakeSource.all[0]?.onopen?.()
    stop.push(subscribeLive('ETHUSDT', '1h', listener()))
    await flush()

    FakeSource.all[1]?.onerror?.()
    expect(btc.onStatus).toHaveBeenLastCalledWith('live')

    FakeSource.all[0]?.onerror?.()
    FakeSource.all[1]?.onopen?.()
    expect(btc.onResync).toHaveBeenCalledTimes(1)

    for (const unsubscribe of stop) unsubscribe?.()
    await flush()
  })
})
