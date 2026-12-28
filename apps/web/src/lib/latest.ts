/**
 * For requests that may answer out of order: each call returns a check that
 * stays true only until the next call.
 */
export function latestOnly(): () => () => boolean {
  let newest = 0
  return () => {
    const mine = ++newest
    return () => mine === newest
  }
}
