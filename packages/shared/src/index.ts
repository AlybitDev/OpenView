/**
 * Wire contract shared by the server and the web app.
 * Keep this package dependency-free: it is bundled into both sides.
 */
export type { Interval, Candle } from './market.ts'
export { INTERVALS } from './market.ts'
