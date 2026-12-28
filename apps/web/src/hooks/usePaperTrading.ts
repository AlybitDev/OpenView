import { useEffect, useSyncExternalStore } from 'react'
import { subscribeLive } from '../data/liveStream'
import { follow, forgetPrice, marketsOf, onPrice, priceStore } from '../trading/account'
import type { PaperState, Prices } from '../trading/engine'
import { paperStore } from '../trading/store'

export function usePaperAccount(): PaperState {
  return useSyncExternalStore(paperStore.subscribe, paperStore.get)
}

export function usePaperPrices(): Prices {
  return useSyncExternalStore(priceStore.subscribe, priceStore.get)
}

/** What the server accepts on one connection, charts included. */
const MAX_STREAMS = 32

/**
 * Follows the live price of every market held or on screen. Orders fill from
 * this feed only, so bar replay never trades, and a market whose feed drops has
 * no price until it is back.
 */
export function usePaperFeed(watched: readonly string[], chartStreams: number): void {
  const account = usePaperAccount()
  const key = [...new Set([...marketsOf(account), ...watched])].slice(0, MAX_STREAMS - chartStreams).join(',')

  useEffect(() => {
    const symbols = key.split(',')
    follow(symbols)
    const stops = symbols.map((symbol) =>
      subscribeLive(symbol, '1m', {
        onCandle: (candle) => onPrice(symbol, candle.close),
        onResync: () => {},
        onStatus: (status) => {
          if (status === 'offline') forgetPrice(symbol)
        },
      }),
    )
    return () => {
      for (const stop of stops) stop?.()
    }
  }, [key])
}
