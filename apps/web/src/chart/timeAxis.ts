/** Calendar-aware time ticks, so labels land on round times at any zoom. */
export interface TimeTick {
  index: number
  label: string
  /** Day, month and year starts stand out from intraday ticks. */
  major: boolean
}

const MINUTE = 60_000
const DAY = 1440 * MINUTE
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 240, 360, 720].map((m) => m * MINUTE)
const DAY_STEPS = [1, 2, 4, 7, 14].map((d) => d * DAY)
const MONTH_STEPS = [1, 2, 3, 6, 12, 24, 60]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (value: number) => String(value).padStart(2, '0')

/**
 * Ticks for indices `[first, last]`, at least `minBars` apart. `timeAt` may
 * extrapolate, so the empty space right of the series is labelled too.
 */
export function timeTicks(
  first: number,
  last: number,
  timeAt: (index: number) => number,
  interval: number,
  minBars: number,
): TimeTick[] {
  const wanted = Math.max(1, minBars) * interval
  const step = [...STEPS, ...DAY_STEPS].find((value) => value >= wanted)
  const months = MONTH_STEPS.find((value) => value * 30 * DAY >= wanted) ?? 60

  /** Which tick period a moment belongs to, in local time. */
  const period = (date: Date): number => {
    if (!step) return Math.floor((date.getFullYear() * 12 + date.getMonth()) / months)
    const local = date.getTime() - date.getTimezoneOffset() * MINUTE
    return Math.floor(local / step)
  }

  const ticks: TimeTick[] = []
  let previous = new Date(timeAt(first - 1))
  for (let index = first; index <= last; index += 1) {
    const date = new Date(timeAt(index))
    const last = ticks[ticks.length - 1]
    // Gaps in the data can put two period starts on neighbouring bars. Months
    // vary in length, so month ticks get a little slack.
    const crowded = last !== undefined && index - last.index < minBars * (step ? 1 : 0.9)
    if (period(date) !== period(previous) && !crowded) {
      const newYear = date.getFullYear() !== previous.getFullYear()
      const newMonth = date.getMonth() !== previous.getMonth()
      const newDay = date.getDate() !== previous.getDate()
      const label = newYear
        ? String(date.getFullYear())
        : newMonth
          ? (MONTHS[date.getMonth()] ?? '')
          : newDay
            ? String(date.getDate())
            : `${pad(date.getHours())}:${pad(date.getMinutes())}`
      ticks.push({ index, label, major: newYear || newMonth || newDay })
    }
    previous = date
  }
  return ticks
}

/** The crosshair's full timestamp; daily and longer bars omit the clock. */
export function formatCrosshairTime(time: number, interval: number): string {
  const date = new Date(time)
  const day = `${date.getDate()} ${MONTHS[date.getMonth()]} ’${pad(date.getFullYear() % 100)}`
  return interval >= DAY ? day : `${day}  ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
