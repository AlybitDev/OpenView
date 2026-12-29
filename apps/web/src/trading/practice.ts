/**
 * Paper trading on bar replay: an account of its own, priced by the bars as
 * they are revealed, never by the live market.
 */
import type { Candle } from '@openview/shared'
import { randomId } from '../lib/id.ts'
import { createDesk, type Desk } from './account.ts'
import { newAccount, type PaperState } from './engine.ts'
import { createPaperStore } from './store.ts'

export interface Practice {
  session: string
  symbol: string
  desk: Desk
  /** The time of the newest bar revealed. */
  clock(): number
  /** Plays the bars up to `cursor` that have not been seen before. */
  advance(cursor: number): void
  /** False while looking back: trading on bars already seen would be cheating. */
  canTrade(cursor: number): boolean
  /** Closes what is open at the last revealed price. */
  finish(): void
}

/** The likely order of prices inside a bar: the far end of its direction last. */
export const barPath = ({ open, high, low, close }: Candle): number[] =>
  close >= open ? [open, low, high, close] : [open, high, low, close]

export function createPractice(
  symbol: string,
  candles: readonly Candle[],
  start: number,
  settings: Pick<PaperState, 'startingBalance' | 'leverage' | 'commission'>,
): Practice {
  let saved = JSON.stringify(newAccount(settings.startingBalance, settings.leverage, settings.commission))
  let revealed = start
  const clock = () => candles[revealed]?.time ?? 0
  // The bar on screen; behind the newest revealed one, nothing may be changed.
  let shown = start
  const account = createDesk(
    createPaperStore(() => ({ getItem: () => saved, setItem: (_key, value) => void (saved = value) })),
    clock,
  )
  const locked = <Args extends unknown[]>(action: (...args: Args) => string | null) =>
    (...args: Args): string | null =>
      shown < revealed ? 'Step forward to the newest bar to trade' : action(...args)
  const desk: Desk = {
    ...account,
    submitOrder: locked(account.submitOrder),
    cancel: locked(account.cancel),
    modify: locked(account.modify),
    protect: locked(account.protect),
    close: locked(account.close),
    reverse: locked(account.reverse),
  }
  desk.follow([symbol])
  const first = candles[start]
  if (first) desk.onPrice(symbol, first.close)

  return {
    session: randomId(),
    symbol,
    desk,
    clock,
    advance(cursor) {
      shown = cursor
      while (revealed < Math.min(cursor, candles.length - 1)) {
        revealed += 1
        const bar = candles[revealed]
        if (bar) for (const price of barPath(bar)) desk.onPrice(symbol, price)
      }
    },
    canTrade: (cursor) => cursor >= revealed,
    finish() {
      // Also while looking back: it ends at the last revealed price.
      for (const order of account.store.get().orders) account.cancel(order.id)
      for (const position of account.store.get().positions) account.close(position.symbol)
    },
  }
}

const sessions = new Map<string, Practice>()

/** The practice account of each chart that is replaying, for the assistant. */
export const practices = {
  get: (paneId: string): Practice | undefined => sessions.get(paneId),
  set(paneId: string, practice: Practice): () => void {
    sessions.set(paneId, practice)
    return () => {
      if (sessions.get(paneId) === practice) sessions.delete(paneId)
    }
  },
}
