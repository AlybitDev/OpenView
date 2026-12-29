/** Keeps the journal up to date with an account, and pictures new trades. */
import type { ChartController } from '../chart/controller'
import { recordAccount, type Trade, type TradeMode } from './journal.ts'
import { journalStore } from './journalStore.ts'
import type { PaperStore } from './store.ts'

const WIDTH = 480

/** The chart as it stands, small, with the trade's entry and stop marked. */
export function thumbnail(chart: ChartController, trade: Pick<Trade, 'entry' | 'stops'>): string | undefined {
  const full = chart.snapshot()
  if (full.width === 0 || full.height === 0) return undefined
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = Math.round((full.height / full.width) * WIDTH)
  const ctx = canvas.getContext('2d')
  if (!ctx) return undefined
  ctx.drawImage(full, 0, 0, canvas.width, canvas.height)
  const scale = (window.devicePixelRatio || 1) * (WIDTH / full.width)
  const lines = [
    { price: trade.entry, color: '#2962ff' },
    { price: trade.stops.at(-1)?.price, color: '#ef5350' },
  ]
  for (const { price, color } of lines) {
    const y = price === null || price === undefined ? null : chart.priceToPixel(price)
    if (y === null) continue
    ctx.fillStyle = color
    ctx.fillRect(0, Math.round(y * scale), canvas.width, 1)
  }
  return canvas.toDataURL('image/jpeg', 0.7)
}

export function keepJournal(
  store: PaperStore,
  options: {
    mode: TradeMode
    session?: string
    /** When stop moves happen; the replayed bar's time in practice. */
    clock?: () => number
    chartFor: (symbol: string) => ChartController | undefined
  },
): () => void {
  const { mode, session, chartFor, clock = Date.now } = options
  function record() {
    const added: string[] = []
    journalStore.update((journal) => {
      const next = recordAccount(journal, store.get(), {
        mode,
        ...(session === undefined ? {} : { session }),
        now: clock(),
      })
      const known = new Set(journal.map((trade) => trade.id))
      added.push(...next.filter((trade) => !known.has(trade.id) && trade.closedAt === undefined).map((trade) => trade.id))
      return next
    })
    if (added.length === 0) return
    journalStore.update((journal) => {
      if (!journal.some((trade) => added.includes(trade.id))) return journal
      return journal.map((trade) => {
        const chart = added.includes(trade.id) ? chartFor(trade.symbol) : undefined
        const image = chart && thumbnail(chart, trade)
        return image ? { ...trade, image } : trade
      })
    })
  }
  record()
  return store.subscribe(record)
}
