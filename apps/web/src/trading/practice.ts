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
  const desk = createDesk(
    createPaperStore(() => ({ getItem: () => saved, setItem: (_key, value) => void (saved = value) })),
    clock,
  )
  desk.follow([symbol])
  const first = candles[start]
  if (first) desk.onPrice(symbol, first.close)

  return {
    session: randomId(),
    symbol,
    desk,
    clock,
    advance(cursor) {
      while (revealed < Math.min(cursor, candles.length - 1)) {
        revealed += 1
        const bar = candles[revealed]
        if (bar) for (const price of barPath(bar)) desk.onPrice(symbol, price)
      }
    },
    canTrade: (cursor) => cursor >= revealed,
    finish() {
      for (const order of desk.store.get().orders) desk.cancel(order.id)
      for (const position of desk.store.get().positions) desk.close(position.symbol)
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
