/**
 * Wire contract shared by the server and the web app.
 * Keep this package dependency-free: it is bundled into both sides.
 */
export type {
  ApiErrorBody,
  Candle,
  CandlesResponse,
  ErrorCode,
  ExchangeSummary,
  Interval,
} from './market.ts'
export { INTERVALS, MAX_CANDLE_LIMIT, isInterval } from './market.ts'
export type {
  AgentCommand,
  AgentDrawing,
  AgentReply,
  AgentRequest,
  AgentStatus,
  ChatEvent,
  ChatMessage,
  WorkspaceAction,
  AgentAccounts,
  AgentProviderId,
} from './agent.ts'
export { WORKSPACE_ACTIONS } from './agent.ts'
export type { PriceLevel } from './levels.ts'
export { findLevels } from './levels.ts'
