import { formatAdaptive } from '../lib/format.ts'
import type { Fill } from './engine.ts'

/** One notice for every fill newer than the last one announced, oldest first. */
export function announceFills(fills: readonly Fill[], announced: string | undefined): string | null {
  const seen = fills.findIndex((fill) => fill.id === announced)
  const unseen = fills.slice(0, seen < 0 ? fills.length : seen).reverse()
  if (unseen.length === 0) return null
  return unseen
    .map((f) => `${f.side === 'buy' ? 'Bought' : 'Sold'} ${f.qty} ${f.symbol} at ${formatAdaptive(f.price)}`)
    .join(' · ')
}
