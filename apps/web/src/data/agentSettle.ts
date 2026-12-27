const LOAD_WAIT_MS = 6000

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

/**
 * Holds a reply until the screen shows the change, so the assistant's next step
 * can rely on it.
 */
export async function settle(
  action: string,
  result: unknown,
  ready: () => boolean,
  pause: (ms: number) => Promise<void> = sleep,
  now: () => number = Date.now,
): Promise<unknown> {
  await pause(60)
  const deadline = now() + LOAD_WAIT_MS
  while (!ready() && now() < deadline) await pause(100)
  if (ready()) return result
  // A range is only real once applied: the next step would read the old view.
  if (action === 'set_range') throw new Error('Older history is still loading, so the range is not shown yet.')
  // Other changes were made; only their data is still on its way.
  return { ...(result as object), loaded: false }
}
