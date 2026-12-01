/** One bar's close, used to fit a regression trend. */
export interface RegressionSample {
  index: number
  price: number
}

/** A least-squares fit through price over a bar range. */
export interface Regression {
  /** First bar in the fit. */
  from: number
  /** Last bar in the fit. */
  to: number
  /** Price change per bar. */
  slope: number
  /** Fitted price at bar zero. */
  intercept: number
  /** Population standard deviation of the residuals, in price units. */
  deviation: number
}

/**
 * Fits a straight line to `samples` by ordinary least squares. The tool draws
 * the fitted line as its base and one standard deviation of the residuals as
 * each band. Returns null when a line cannot be fitted.
 */
export function linearRegression(samples: readonly RegressionSample[]): Regression | null {
  if (samples.length < 2) return null

  let sumX = 0
  let sumY = 0
  let from = samples[0]?.index ?? 0
  let to = from

  for (const sample of samples) {
    sumX += sample.index
    sumY += sample.price
    from = Math.min(from, sample.index)
    to = Math.max(to, sample.index)
  }

  const meanX = sumX / samples.length
  const meanY = sumY / samples.length

  let covariance = 0
  let varianceX = 0
  for (const sample of samples) {
    const dx = sample.index - meanX
    covariance += dx * (sample.price - meanY)
    varianceX += dx * dx
  }

  // Every sample on one bar: there is no slope to fit.
  if (varianceX === 0) return null

  const slope = covariance / varianceX
  const intercept = meanY - slope * meanX

  let residuals = 0
  for (const sample of samples) {
    const residual = sample.price - (intercept + slope * sample.index)
    residuals += residual * residual
  }

  return {
    from,
    to,
    slope,
    intercept,
    deviation: Math.sqrt(residuals / samples.length),
  }
}

/** Fitted price at a bar index, including outside the sampled range. */
export function regressionValue(regression: Regression, index: number): number {
  return regression.intercept + regression.slope * index
}
