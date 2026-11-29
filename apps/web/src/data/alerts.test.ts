import { describe, expect, it } from 'vitest'
import { checkAlerts, type PriceAlert } from './alerts.ts'

function alert(partial: Partial<PriceAlert> = {}): PriceAlert {
  return {
    id: 'a',
    symbol: 'BTCUSDT',
    condition: 'crossing',
    price: 100,
    createdAt: 0,
    status: 'active',
    ...partial,
  }
}

describe('checkAlerts', () => {
  it('fires a crossing in both directions', () => {
    const up = checkAlerts([alert()], { BTCUSDT: 101 }, { BTCUSDT: 99 }, 5)
    const down = checkAlerts([alert()], { BTCUSDT: 99 }, { BTCUSDT: 101 }, 6)
    expect(up).toEqual([{ alertId: 'a', price: 101, time: 5 }])
    expect(down).toEqual([{ alertId: 'a', price: 99, time: 6 }])
  })

  it('does not fire while the price stays on one side', () => {
    expect(checkAlerts([alert()], { BTCUSDT: 102 }, { BTCUSDT: 101 }, 5)).toEqual([])
    expect(checkAlerts([alert()], { BTCUSDT: 98 }, { BTCUSDT: 99 }, 5)).toEqual([])
  })

  it('respects the direction of above and below alerts', () => {
    expect(checkAlerts([alert({ condition: 'above' })], { BTCUSDT: 99 }, { BTCUSDT: 101 }, 1)).toEqual(
      [],
    )
    expect(checkAlerts([alert({ condition: 'below' })], { BTCUSDT: 101 }, { BTCUSDT: 99 }, 1)).toEqual(
      [],
    )
    expect(checkAlerts([alert({ condition: 'above' })], { BTCUSDT: 101 }, { BTCUSDT: 99 }, 1)).toHaveLength(1)
  })

  it('ignores alerts that are not active', () => {
    expect(
      checkAlerts([alert({ status: 'triggered' })], { BTCUSDT: 101 }, { BTCUSDT: 99 }, 1),
    ).toEqual([])
  })

  it('needs both samples', () => {
    expect(checkAlerts([alert()], { BTCUSDT: 101 }, {}, 1)).toEqual([])
    expect(checkAlerts([alert()], {}, { BTCUSDT: 99 }, 1)).toEqual([])
  })

  it('ignores other symbols', () => {
    expect(checkAlerts([alert()], { ETHUSDT: 9999 }, { ETHUSDT: 1 }, 1)).toEqual([])
  })

  it('handles an exact touch', () => {
    expect(checkAlerts([alert()], { BTCUSDT: 100 }, { BTCUSDT: 99 }, 1)).toHaveLength(1)
    expect(checkAlerts([alert()], { BTCUSDT: 100 }, { BTCUSDT: 100 }, 1)).toEqual([])
  })
})
