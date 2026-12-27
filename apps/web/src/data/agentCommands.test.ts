import { describe, expect, it, vi } from 'vitest'
import { patchPanes, runAgentCommand, type AgentChart } from './agentCommands'
import { createDrawingStore } from './drawingStore'

const candles = [0, 1].map((i) => ({ time: i * 60_000, open: 1, high: 2, low: 1, close: 1.5, volume: 1 }))

function chart(): AgentChart {
  let id = 0
  return {
    symbol: 'BTCUSDT',
    interval: '1m',
    candles,
    store: createDrawingStore(null),
    setChart: vi.fn(),
    reveal: vi.fn(),
    notify: vi.fn(),
    newId: () => `a${(id += 1)}`,
  }
}

const line = { tool: 'horizontal', points: [{ price: 5 }], text: 'Support' }

describe('runAgentCommand', () => {
  it('draws at the newest candle and marks the drawing as the assistant’s', () => {
    const target = chart()
    runAgentCommand({ type: 'draw', drawings: [line] }, target)
    expect(target.store.get('BTCUSDT')[0]).toMatchObject({
      kind: 'horizontal',
      agent: true,
      text: 'Support',
      points: [{ time: 60_000, price: 5 }],
    })
    expect(target.reveal).toHaveBeenCalledWith('BTCUSDT', ['a1'])
  })

  it('adds nothing when any drawing is wrong', () => {
    const target = chart()
    const bad = { tool: 'trendline', points: [{ price: 1 }] }
    expect(() => runAgentCommand({ type: 'draw', drawings: [line, bad] }, target)).toThrow('2 points')
    expect(target.store.get('BTCUSDT')).toEqual([])
  })

  it('refuses far-off times, and guesses nothing while loading', () => {
    const far = { tool: 'date-range', points: [{ time: 1e21, price: 1 }, { time: 1e21, price: 2 }] }
    expect(() => runAgentCommand({ type: 'draw', drawings: [far] }, chart())).toThrow('out of range')
    const loading = { ...chart(), candles: [] }
    expect(() => runAgentCommand({ type: 'draw', drawings: [line] }, loading)).toThrow('still loading')
  })

  it('will not size a position until it knows the bar spacing', () => {
    const points = [10, 12, 9].map((price) => ({ price, time: 60_000 }))
    const loading = { ...chart(), candles: [] }
    const draw = () => runAgentCommand({ type: 'draw', drawings: [{ tool: 'long-position', points }] }, loading)
    expect(draw).toThrow('still loading')
  })

  it('completes a position from entry, target and stop', () => {
    const target = chart()
    const prices = [{ price: 10 }, { price: 12 }, { price: 9 }]
    runAgentCommand({ type: 'draw', drawings: [{ tool: 'long-position', points: prices }] }, target)
    expect(target.store.get('BTCUSDT')[0]?.points).toHaveLength(4)
  })

  it('will not guess times for a market that is not on screen', () => {
    expect(() => runAgentCommand({ type: 'draw', symbol: 'ETHUSDT', drawings: [line] }, chart())).toThrow('set_chart')
  })

  it('clears only its own drawings unless ids are given, and never locked ones', () => {
    const target = chart()
    runAgentCommand({ type: 'draw', drawings: [line, line] }, target)
    const [first, second] = target.store.get('BTCUSDT')
    if (!first || !second) throw new Error('expected two drawings')
    const mine = { ...first, id: 'mine', agent: false }
    target.store.commit('BTCUSDT', [mine, first, { ...second, locked: true }])

    expect(runAgentCommand({ type: 'remove' }, target)).toMatchObject({ removed: 1 })
    expect(target.store.get('BTCUSDT').map((d) => d.id)).toEqual(['mine', 'a2'])
    expect(runAgentCommand({ type: 'remove', ids: ['mine', 'a2'] }, target)).toMatchObject({ removed: 1 })
  })
})

describe('patchPanes', () => {
  const panes = [
    { symbol: 'BTCUSDT', interval: '1m' as const },
    { symbol: 'BTCUSDT', interval: '1m' as const },
  ]

  it('synchronises each setting on its own', () => {
    const next = patchPanes(panes, 0, { symbol: 'ETHUSDT', interval: '1h' }, { symbol: true, interval: false })
    expect(next).toEqual([
      { symbol: 'ETHUSDT', interval: '1h' },
      { symbol: 'ETHUSDT', interval: '1m' },
    ])
  })

  it('leaves a pane untouched when nothing changes', () => {
    expect(patchPanes(panes, 0, { symbol: 'BTCUSDT' }, { symbol: true, interval: true })[0]).toBe(panes[0])
  })
})
