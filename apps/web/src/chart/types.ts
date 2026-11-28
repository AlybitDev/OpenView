/** Wire types live in the shared package; the web app must not redeclare them. */
export type { Candle } from '@openview/shared'

/** Half-open range of candle indices currently drawn: `[from, to)`. */
export interface Viewport {
  from: number
  to: number
}
