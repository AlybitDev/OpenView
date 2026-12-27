/** Messages between the server's MCP endpoint and the open chart. */
import type { Interval } from './market.ts'

export interface AgentDrawing {
  /** A drawing tool id such as `trendline`; `list_tools` names them all. */
  tool: string
  /** `time` is ms since the epoch; omitted means the newest candle. */
  points: { time?: number; price: number }[]
  color?: string
  width?: number
  style?: 'solid' | 'dashed' | 'dotted'
  text?: string
}

export type AgentCommand =
  | { type: 'get_chart' }
  | { type: 'list_tools' }
  | { type: 'list_drawings'; symbol?: string }
  | { type: 'draw'; symbol?: string; drawings: AgentDrawing[] }
  /** Without `ids`, removes only what the assistant drew. */
  | { type: 'remove'; symbol?: string; ids?: string[] }
  | { type: 'set_chart'; symbol?: string; interval?: Interval }

export interface AgentRequest {
  id: string
  command: AgentCommand
}

export type AgentReply = { id: string } & ({ ok: true; result: unknown } | { ok: false; error: string })
