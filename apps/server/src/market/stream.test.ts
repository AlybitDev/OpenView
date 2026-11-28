import { describe, expect, it, vi } from 'vitest'
import {
  binanceStreamUrl,
  createCandleStreamHub,
  parseKline,
  type SocketHandlers,
  type StreamKey,
} from './stream.ts'

const key: StreamKey = { symbol: 'BTCUSDT', interval: '15m' }

const klinePayload = JSON.stringify({
  e: 'kline',
  k: {
    t: 1795893300000,
    o: '59313.93',
    h: '59336.53',
    l: '59259.05',
    c: '59317.59',
    v: '12.79695',
    x: false,
  },
})

function fakeSockets() {
  const created: { url: string; handlers: SocketHandlers; closed: boolean }[] = []
  const createSocket = vi.fn((url: string, handlers: SocketHandlers) => {
    const record = { url, handlers, closed: false }
    created.push(record)
    return {
      close() {
        record.closed = true
      },
    }
  })
  return { createSocket, created }
}

describe('parseKline', () => {
  it('maps a Binance kline payload', () => {
    expect(parseKline(klinePayload)).toEqual({
      time: 1795893300000,
      open: 59313.93,
      high: 59336.53,
      low: 59259.05,
      close: 59317.59,
      volume: 12.79695,
      closed: false,
    })
  })

  it('marks closed candles', () => {
    const closed = JSON.stringify({ k: { ...JSON.parse(klinePayload).k, x: true } })
    expect(parseKline(closed)?.closed).toBe(true)
  })

  it('rejects junk', () => {
    expect(parseKline('not json')).toBeNull()
    expect(parseKline('[1,2,3]')).toBeNull()
    expect(parseKline('{}')).toBeNull()
    expect(parseKline(JSON.stringify({ k: { t: 1, o: '', h: '2', l: '1', c: '2', v: '1' } }))).toBeNull()
  })
})

describe('binanceStreamUrl', () => {
  it('builds a lowercase kline stream URL', () => {
    expect(binanceStreamUrl(key)).toBe('wss://stream.binance.com:9443/ws/btcusdt@kline_15m')
    expect(binanceStreamUrl(key, 'wss://example.test/')).toBe('wss://example.test/ws/btcusdt@kline_15m')
  })
})

describe('createCandleStreamHub', () => {
  it('shares one upstream socket between subscribers', () => {
    const { createSocket, created } = fakeSockets()
    const hub = createCandleStreamHub({ createSocket, streamUrl: () => 'wss://upstream' })

    const a = vi.fn()
    const b = vi.fn()
    hub.subscribe(key, a)
    hub.subscribe(key, b)

    expect(created).toHaveLength(1)
    created[0]?.handlers.onMessage(klinePayload)

    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
    expect(a.mock.calls[0]?.[0]).toMatchObject({
      type: 'candle',
      candle: { close: 59317.59, closed: false },
    })

    hub.shutdown()
  })

  it('keeps a socket per symbol+interval', () => {
    const { createSocket, created } = fakeSockets()
    const hub = createCandleStreamHub({ createSocket, streamUrl: (stream) => stream.symbol })

    hub.subscribe(key, () => {})
    hub.subscribe({ symbol: 'ETHUSDT', interval: '1h' }, () => {})
    expect(created).toHaveLength(2)
    expect(hub.upstreamCount()).toBe(2)

    hub.shutdown()
  })

  it('closes the upstream socket when the last subscriber leaves', () => {
    const { createSocket, created } = fakeSockets()
    const hub = createCandleStreamHub({ createSocket, streamUrl: () => 'wss://upstream' })

    const first = hub.subscribe(key, () => {})
    const second = hub.subscribe(key, () => {})
    first.close()
    expect(created[0]?.closed).toBe(false)

    second.close()
    expect(created[0]?.closed).toBe(true)
    expect(hub.upstreamCount()).toBe(0)
  })

  it('reconnects while subscribers remain', () => {
    vi.useFakeTimers()
    const { createSocket, created } = fakeSockets()
    const hub = createCandleStreamHub({
      createSocket,
      streamUrl: () => 'wss://upstream',
      reconnectDelayMs: 500,
    })

    hub.subscribe(key, () => {})
    created[0]?.handlers.onClose()
    expect(created).toHaveLength(1)

    vi.advanceTimersByTime(500)
    expect(created).toHaveLength(2)

    vi.useRealTimers()
    hub.shutdown()
  })

  it('does not reconnect after the last subscriber leaves', () => {
    vi.useFakeTimers()
    const { createSocket, created } = fakeSockets()
    const hub = createCandleStreamHub({
      createSocket,
      streamUrl: () => 'wss://upstream',
      reconnectDelayMs: 500,
    })

    const subscription = hub.subscribe(key, () => {})
    created[0]?.handlers.onClose()
    subscription.close()

    vi.advanceTimersByTime(5_000)
    expect(created).toHaveLength(1)

    vi.useRealTimers()
  })

  it('announces a resync when the upstream reconnects', () => {
    vi.useFakeTimers()
    const { createSocket, created } = fakeSockets()
    const hub = createCandleStreamHub({
      createSocket,
      streamUrl: () => 'wss://upstream',
      reconnectDelayMs: 500,
    })

    const listener = vi.fn()
    hub.subscribe(key, listener)
    created[0]?.handlers.onClose()
    vi.advanceTimersByTime(500)

    expect(listener).toHaveBeenCalledWith({ type: 'resync' })

    vi.useRealTimers()
    hub.shutdown()
  })

  it('ignores unparsable messages', () => {
    const { createSocket, created } = fakeSockets()
    const hub = createCandleStreamHub({ createSocket, streamUrl: () => 'wss://upstream' })

    const listener = vi.fn()
    hub.subscribe(key, listener)
    created[0]?.handlers.onMessage('garbage')

    expect(listener).not.toHaveBeenCalled()
    hub.shutdown()
  })
})
