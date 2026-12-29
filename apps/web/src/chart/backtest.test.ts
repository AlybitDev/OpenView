import { describe, expect, it } from 'vitest'
import { backtest, describeStrategy, parseStrategy } from './backtest'

const bar = (i: number, open: number, close: number, high = Math.max(open, close), low = Math.min(open, close)) => ({
  time: i,
  open,
  high,
  low,
  close,
  volume: 1,
})
const rule = (op: string, price: number) => ({ left: { source: 'close' }, op, right: price })
const idea = (extra: object) => parseStrategy({ entry: [rule('below', 95)], exit: [rule('above', 105)], ...extra })

describe('a backtest', () => {
  const candles = [bar(0, 100, 100), bar(1, 100, 90), bar(2, 91, 100), bar(3, 101, 110), bar(4, 111, 112)]

  it('fills at the open after the bar that decided', () => {
    const result = backtest(candles, idea({}), 0)
    expect(result.trades).toEqual([
      { entryTime: 2, entry: 91, exitTime: 4, exit: 111, reason: 'rule', percent: expect.closeTo(21.978, 3) },
    ])
    expect(result).toMatchObject({ wins: 1, winRate: 100, holdPercent: 12, bars: 5 })
  })

  it('takes the stop first when a bar reaches both, and fills a gap at the open', () => {
    const wild = [bar(0, 100, 90), bar(1, 100, 100, 130, 70)]
    expect(backtest(wild, idea({ stop_percent: 10, target_percent: 10 }), 0).trades[0]).toMatchObject({ exit: 90, reason: 'stop' })
    const gap = [bar(0, 100, 90), bar(1, 100, 100), bar(2, 50, 55)]
    expect(backtest(gap, idea({ stop_percent: 10 }), 0).trades[0]).toMatchObject({ exit: 50, reason: 'stop' })
  })

  it('fills a target the bar opens past, even if the stop is reached later', () => {
    const gap = [bar(0, 100, 90), bar(1, 100, 100), bar(2, 110, 92, 110, 85)]
    const idea5 = idea({ stop_percent: 5, target_percent: 5 })
    expect(backtest(gap, idea5, 0).trades[0]).toMatchObject({ exit: 110, reason: 'target' })
    const short = [bar(0, 100, 90), bar(1, 100, 100), bar(2, 90, 108, 110, 90)]
    expect(backtest(short, idea({ side: 'short', stop_percent: 5, target_percent: 5 }), 0).trades[0]).toMatchObject({
      exit: 90,
      reason: 'target',
    })
  })

  it('stops trading once the account is gone', () => {
    const strategy = parseStrategy({ side: 'short', entry: [rule('below', 125)], exit: [rule('above', 125)] })
    const wild = [bar(0, 100, 100), bar(1, 100, 400), bar(2, 400, 100), bar(3, 100, 400), bar(4, 400, 400)]
    const result = backtest(wild, strategy, 0)
    expect(result.trades).toHaveLength(1)
    expect([result.totalPercent, result.maxDrawdown]).toEqual([-100, 100])
  })

  it('crosses only from the bar after an indicator starts, and breaks only past bars’ extremes', () => {
    const run = (entry: object, closes: number[]) =>
      backtest(
        closes.map((close, i) => bar(i, close, close)),
        parseStrategy({ entry: [entry], stop_percent: 99 }),
        0,
      ).trades[0]?.entryTime
    const sma2 = { left: { source: 'close' }, op: 'crosses_above', right: { source: 'sma', period: 3 } }
    // Above its average as soon as there is one, which is no crossing.
    expect(run(sma2, [1, 2, 3, 4, 5])).toBeUndefined()
    expect(run(sma2, [5, 4, 3, 9, 9])).toBe(4)
    const breakout = { left: { source: 'close' }, op: 'above', right: { source: 'highest', period: 2 } }
    expect(run(breakout, [10, 11, 11, 12, 12])).toBe(4)
  })

  it('counts an open trade at the last price, and the fall on the way', () => {
    const falling = [bar(0, 100, 90), bar(1, 100, 80), bar(2, 80, 60)]
    const result = backtest(falling, idea({}), 0)
    expect(result.trades[0]).toMatchObject({ reason: 'end', percent: -40 })
    expect(result.maxDrawdown).toBeCloseTo(40)
  })

  it('works short', () => {
    const result = backtest([bar(0, 100, 90), bar(1, 100, 80)], idea({ side: 'short' }), 0)
    expect(result.totalPercent).toBeCloseTo(20)
  })

  it('refuses rules it cannot run', () => {
    expect(() => parseStrategy({ entry: [] })).toThrow('entry')
    expect(() => parseStrategy({ entry: [{ left: { source: 'macd', period: 5 }, op: 'above', right: 0 }] })).toThrow('MACD')
    expect(() => parseStrategy({ entry: [rule('below', 1)] })).toThrow('get out')
    expect(() => parseStrategy({ entry: [{ left: { source: 'magic' }, op: 'above', right: 1 }] })).toThrow('sources')
  })

  it('says the rules back', () => {
    const strategy = parseStrategy({
      entry: [{ left: { source: 'rsi' }, op: 'crosses_below', right: 30 }],
      exit: [{ left: { source: 'rsi' }, op: 'above', right: 60 }],
      stop_percent: 5,
    })
    expect(describeStrategy(strategy)).toEqual(['Buy when RSI 14 crosses below 30', 'Get out when RSI 14 above 60, or at a 5% stop'])
  })
})
