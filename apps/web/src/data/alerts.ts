/** A price alert and the log entry it produces when it fires. */
export type AlertCondition = 'crossing' | 'above' | 'below'
export type AlertStatus = 'active' | 'triggered' | 'stopped'

export interface PriceAlert {
  id: string
  symbol: string
  condition: AlertCondition
  price: number
  createdAt: number
  status: AlertStatus
  triggeredAt?: number
}

export interface AlertEvent {
  id: string
  alertId: string
  symbol: string
  condition: AlertCondition
  target: number
  price: number
  time: number
}

export interface AlertTrigger {
  alertId: string
  price: number
  time: number
}

/**
 * Fires an alert when the price crosses its target between two samples. Both
 * samples are required: without a previous price an alert that is already past
 * its level at creation would fire immediately, which is not what "crossing"
 * means. `above`/`below` are one-directional crossings.
 */
export function checkAlerts(
  alerts: readonly PriceAlert[],
  prices: Readonly<Record<string, number>>,
  previous: Readonly<Record<string, number>>,
  now: number,
): AlertTrigger[] {
  const triggered: AlertTrigger[] = []

  for (const alert of alerts) {
    if (alert.status !== 'active') continue

    const current = prices[alert.symbol]
    const before = previous[alert.symbol]
    if (current === undefined || before === undefined) continue

    const crossedUp = before < alert.price && current >= alert.price
    const crossedDown = before > alert.price && current <= alert.price
    const fires =
      alert.condition === 'above'
        ? crossedUp
        : alert.condition === 'below'
          ? crossedDown
          : crossedUp || crossedDown

    if (fires) triggered.push({ alertId: alert.id, price: current, time: now })
  }

  return triggered
}

/** Human sentence for a log row: `BTCUSDT crossing 60,000.00`. */
export function describeAlert(alert: Pick<PriceAlert, 'symbol' | 'condition' | 'price'>): string {
  const verb = alert.condition === 'above' ? 'above' : alert.condition === 'below' ? 'below' : 'crossing'
  return `${alert.symbol} ${verb} ${alert.price}`
}
