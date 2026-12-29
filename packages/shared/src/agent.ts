/** Messages between the server's MCP endpoint and the open chart. */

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
  /** Anything else a person can do in the app; the browser validates `args`. */
  | { type: 'workspace'; action: WorkspaceAction; args: Record<string, unknown> }

export const WORKSPACE_ACTIONS = [
  'get_workspace',
  'set_chart',
  'set_layout',
  'open_chart',
  'close_chart',
  'focus_chart',
  'set_chart_type',
  'set_indicators',
  'control_view',
  'set_range',
  'replay',
  'manage_watchlist',
  'manage_alerts',
  'manage_layouts',
  'update_drawings',
  'history',
  'drawing_settings',
  'show_panel',
  'save_screenshot',
  'search_symbols',
  'list_indicators',
  'set_theme',
  'get_paper',
  'get_journal',
  'journal_note',
  'scan_watchlist',
  'backtest',
  'paper_order',
  'paper_position',
  'paper_account',
  'drawing_templates',
] as const

export type WorkspaceAction = (typeof WORKSPACE_ACTIONS)[number]

export interface AgentRequest {
  id: string
  command: AgentCommand
}

export type AgentReply = { id: string } & ({ ok: true; result: unknown } | { ok: false; error: string })

/** One line of the chat panel's conversation. */
export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
}

/** What the server streams back while the assistant works, one JSON per line. */
export type ChatEvent =
  | { type: 'text'; delta: string }
  /**
   * `detail` says in a few words what the call acted on. `at` is how much reply
   * text came before the call, when that is not simply all of it so far.
   */
  | { type: 'tool'; id: string; name: string; status: 'running' | 'done' | 'failed'; detail?: string; at?: number }
  | { type: 'error'; message: string }
  | { type: 'done' }

export type AgentStatus =
  | { enabled: true; provider: 'anthropic' | 'openai' | 'chatgpt' | 'claude-code'; model: string }
  | { enabled: false; reason: string }

/** The sign-ins the panel offers to switch between. */
export type AgentProviderId = 'chatgpt' | 'claude-code'

export interface AgentAccounts {
  active: Extract<AgentStatus, { enabled: true }>['provider'] | null
  claude: { installed: boolean; signedIn: boolean }
  chatgpt: {
    /** `null` when signed out. */
    email: string | null
    models: { id: string; name: string }[]
    model: string | null
    /** A sign-in has been started and not finished. */
    pending: boolean
    problem: string | null
  }
}
