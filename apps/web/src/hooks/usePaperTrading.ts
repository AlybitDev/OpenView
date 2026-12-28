import { useEffect, useSyncExternalStore } from 'react'
import { subscribeLive } from '../data/liveStream'
import { marketsOf, onPrice, priceStore } from '../trading/account'
import type { PaperState, Prices } from '../trading/engine'
import { paperStore } from '../trading/store'

export function usePaperAccount(): PaperState {
  return useSyncExternalStore(paperStore.subscribe, paperStore.get)
}

export function usePaperPrices(): Prices {
  return useSyncExternalStore(priceStore.subscribe, priceStore.get)
}

/**
 * Follows the live price of every market on screen or held. Orders fill from
 * this feed only, so bar replay never trades.
 */
export function usePaperFeed(watched: readonly string[]): void {
  const account = usePaperAccount()
  const key = [...new Set([...marketsOf(account), ...watched])].slice(0, 16).join(',')

  useEffect(() => {
    const stops = key.split(',').map((symbol) =>
      subscribeLive(symbol, '1m', {
        onCandle: (candle) => onPrice(symbol, candle.close),
        onResync: () => {},
        onStatus: () => {},
      }),
    )
    return () => {
      for (const stop of stops) stop?.()
    }
  }, [key])
}
