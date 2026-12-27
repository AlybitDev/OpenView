/**
 * Follows one range request from the assistant until it is on screen, replaced,
 * overridden by the user, or too slow. Every request ends exactly once.
 */
const WAIT_MS = 6000

export interface RangeWaiter {
  /** `cancel` must stop a late command from moving the chart, synchronously. */
  wait(nonce: number, cancel: () => void): Promise<void>
  /** The pane finished with a command; `applied` is false if the user moved the chart. */
  finished(nonce: number, applied: boolean): void
  /** The app's pending command is now `nonce`, or none. */
  changed(nonce: number | undefined): void
}

export function createRangeWaiter(): RangeWaiter {
  let current: { nonce: number; seen: boolean; end: (error?: string) => void } | null = null
  const replaced = 'The range was replaced before it could be shown.'

  return {
    wait(nonce, cancel) {
      current?.end(replaced)
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          current?.end('Older history took too long to load, so the range was not applied.')
          cancel()
        }, WAIT_MS)
        current = {
          nonce,
          seen: false,
          end(error) {
            clearTimeout(timer)
            current = null
            if (error) reject(new Error(error))
            else resolve()
          },
        }
      })
    },
    finished(nonce, applied) {
      if (current?.nonce === nonce) current.end(applied ? undefined : 'The chart was moved before the range could be shown.')
    },
    changed(nonce) {
      if (!current) return
      if (nonce === current.nonce) {
        current.seen = true
        return
      }
      // The app may still be reporting what came before this request: only a
      // newer command, or the loss of this one once seen, replaces it.
      if (nonce === undefined ? current.seen : nonce > current.nonce) current.end(replaced)
    },
  }
}
