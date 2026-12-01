import { describe, expect, it } from 'vitest'
import { linearRegression, regressionValue } from './regression.ts'

describe('linearRegression', () => {
  it('fits a perfect line with no deviation', () => {
    const regression = linearRegression([
      { index: 0, price: 100 },
      { index: 1, price: 110 },
      { index: 2, price: 120 },
    ])

    expect(regression).not.toBeNull()
    if (!regression) return
    expect(regression.from).toBe(0)
    expect(regression.to).toBe(2)
    expect(regression.slope).toBeCloseTo(10, 6)
    expect(regression.intercept).toBeCloseTo(100, 6)
    expect(regression.deviation).toBeCloseTo(0, 6)
    expect(regressionValue(regression, 3)).toBeCloseTo(130, 6)
  })

  it('reports the population standard deviation of the residuals', () => {
    // Fitted y = 104 + 8x; residuals are -4, 8, -10, 12, -6.
    const regression = linearRegression([
      { index: 0, price: 100 },
      { index: 1, price: 120 },
      { index: 2, price: 110 },
      { index: 3, price: 140 },
      { index: 4, price: 130 },
    ])

    expect(regression).not.toBeNull()
    if (!regression) return
    expect(regression.slope).toBeCloseTo(8, 6)
    expect(regression.intercept).toBeCloseTo(104, 6)
    expect(regression.deviation).toBeCloseTo(Math.sqrt(72), 6)
  })

  it('fits a flat line through equal prices', () => {
    const regression = linearRegression([
      { index: 2, price: 50 },
      { index: 4, price: 50 },
    ])

    expect(regression).not.toBeNull()
    if (!regression) return
    expect(regression.slope).toBeCloseTo(0, 6)
    expect(regression.intercept).toBeCloseTo(50, 6)
    expect(regression.deviation).toBeCloseTo(0, 6)
  })

  it('uses the index range, not the sample order', () => {
    const regression = linearRegression([
      { index: 4, price: 130 },
      { index: 0, price: 100 },
      { index: 2, price: 110 },
    ])

    expect(regression?.from).toBe(0)
    expect(regression?.to).toBe(4)
  })

  it('returns null without two bars or without spread on the time axis', () => {
    expect(linearRegression([])).toBeNull()
    expect(linearRegression([{ index: 1, price: 100 }])).toBeNull()
    expect(
      linearRegression([
        { index: 1, price: 100 },
        { index: 1, price: 200 },
      ]),
    ).toBeNull()
  })
})
