const LOAD_WAIT_MS = 6000

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

/**
 * Holds a reply until the screen shows the change, so the assistant's next step
 * can rely on it.
 */
export async function settle(
  result: unknown,
  ready: () => boolean,
  pause: (ms: number) => Promise<void> = sleep,
  now: () => number = Date.now,
): Promise<unknown> {
  // A range reports its own completion, or that something replaced it.
  if (result instanceof Promise) {
    const late = pause(LOAD_WAIT_MS).then(() => {
      throw new Error('Older history is still loading, so the range is not shown yet.')
    })
    return Promise.race([result, late])
  }
  await pause(60)
  const deadline = now() + LOAD_WAIT_MS
  while (!ready() && now() < deadline) await pause(100)
  if (ready()) return result
  // The change was made; only its data is still on its way.
  return { ...(result as object), loaded: false }
}
