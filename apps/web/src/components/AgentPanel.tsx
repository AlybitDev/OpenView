import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import type { AgentChat } from '../hooks/useAgentChat'
import { AgentAccounts, USAGE_URL } from './AgentAccounts'
import { Icon } from './Icon'
import './SidePanel.css'
import './AgentPanel.css'

interface AgentPanelProps {
  /** Dock width in pixels, driven by the resizer. */
  width?: number
  chat: AgentChat
  onClose: () => void
}

const SUGGESTIONS = [
  'Open 4 charts: BTC, ETH, SOL and BNB on 1h',
  'Find support and resistance and draw them',
  'Add RSI and Bollinger Bands',
  'Replay this chart at 2x speed',
]

const STEP_LABELS: Record<string, string> = {
  get_chart: 'Looked at the chart',
  get_workspace: 'Looked at the screen',
  get_candles: 'Read candles',
  find_levels: 'Searched for levels',
  draw_levels: 'Drew levels',
  draw: 'Drew on the chart',
  list_tools: 'Checked the drawing tools',
  list_drawings: 'Checked drawings',
  remove_drawings: 'Removed drawings',
  update_drawings: 'Edited drawings',
  set_chart: 'Switched chart',
  set_layout: 'Arranged charts',
  open_chart: 'Opened a chart',
  close_chart: 'Closed a chart',
  focus_chart: 'Selected a chart',
  set_chart_type: 'Changed chart style',
  set_indicators: 'Set indicators',
  control_view: 'Adjusted the view',
  set_range: 'Set the time range',
  replay: 'Controlled replay',
  manage_watchlist: 'Updated the watchlist',
  manage_alerts: 'Updated alerts',
  manage_layouts: 'Managed layouts',
  history: 'Undo / redo',
  drawing_settings: 'Changed drawing settings',
  show_panel: 'Switched panel',
  save_screenshot: 'Saved a screenshot',
  search_symbols: 'Searched markets',
  list_indicators: 'Checked indicators',
  set_theme: 'Changed the theme',
  get_paper: 'Checked the paper account',
  paper_order: 'Updated paper orders',
  paper_position: 'Updated a paper position',
  paper_account: 'Changed the paper account',
  drawing_templates: 'Updated drawing templates',
}

const WELCOMED_KEY = 'openview:chatgpt-welcome'

function readWelcomed(): boolean {
  try {
    return localStorage.getItem(WELCOMED_KEY) !== null
  } catch {
    return false
  }
}

function writeWelcomed(): void {
  try {
    localStorage.setItem(WELCOMED_KEY, '1')
  } catch {
    // Blocked storage: it shows again next time.
  }
}

/** Chat with the assistant that works on the charts beside it. */
export function AgentPanel({ width, chat, onClose }: AgentPanelProps): ReactElement {
  const [draft, setDraft] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const { status, entries, busy } = chat
  /** Follow new text only while the reader is at the bottom. */
  const following = useRef(true)
  const ready = status?.enabled === true
  const [choosing, setChoosing] = useState(false)
  const [welcomed, setWelcomed] = useState(() => readWelcomed())
  const onPlan = status?.enabled === true && status.provider === 'chatgpt'
  // With nothing to answer, choosing is the only thing to do.
  const showAccounts = choosing || status?.enabled === false

  useEffect(() => {
    const list = listRef.current
    if (list && following.current) list.scrollTop = list.scrollHeight
  }, [entries])

  // Setup sits at the top of the log, which may be scrolled to old messages.
  useEffect(() => {
    const list = listRef.current
    if (list && showAccounts) list.scrollTop = 0
  }, [showAccounts])

  function submit(text: string) {
    if (!ready || busy || text.trim() === '') return
    setChoosing(false)
    following.current = true
    chat.send(text)
    setDraft('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    submit(draft)
  }

  return (
    <aside className="side-panel agent-panel" aria-label="Assistant" style={width === undefined ? undefined : { flexBasis: width }}>
      <div className="panel-head">
        <h2 className="panel-title">
          Assistant
          {ready && <span className="agent-model">{status.model}</span>}
        </h2>
        <div className="panel-actions">
          <button
            type="button"
            className="panel-icon"
            title="Accounts"
            aria-label="Accounts"
            aria-pressed={showAccounts}
            onClick={() => setChoosing((open) => !open)}
          >
            <Icon name="settings" size={18} />
          </button>
          <button type="button" className="panel-icon" title="New chat" aria-label="New chat" onClick={chat.clear}>
            <Icon name="plus" size={18} />
          </button>
          <button type="button" className="panel-icon panel-close" title="Close panel" aria-label="Close assistant" onClick={onClose}>
            <Icon name="close" size={18} />
          </button>
        </div>
      </div>

      <div className="agent-log" ref={listRef}
        onScroll={({ currentTarget: log }) => {
          following.current = log.scrollHeight - log.scrollTop - log.clientHeight < 40
        }}
        role="log" aria-live="polite">
        {showAccounts && (
          <div className="agent-setup">
            {status?.enabled === false && (
              <>
                <h3>Connect a model</h3>
                <p>{status.reason}</p>
              </>
            )}
            <AgentAccounts state={chat.accounts} />
          </div>
        )}

        {onPlan && !welcomed && (
          <div className="agent-setup agent-welcome">
            <h3>You’re using your ChatGPT plan</h3>
            <p>What you ask here counts against your plan. You can manage usage in ChatGPT settings.</p>
            <button
              type="button"
              className="agent-suggestion"
              onClick={() => {
                writeWelcomed()
                setWelcomed(true)
                setChoosing(false)
              }}
            >
              Got it
            </button>
          </div>
        )}

        {ready && !showAccounts && entries.length === 0 && (
          <div className="agent-empty">
            <h3>Trade ideas, on the chart</h3>
            <p>Ask for anything you could do by hand. You keep control and can undo drawings.</p>
            {SUGGESTIONS.map((suggestion) => (
              <button key={suggestion} type="button" className="agent-suggestion" onClick={() => submit(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {!choosing && entries.map((entry, i) => {
          const working = busy && i === entries.length - 1 && entry.role === 'assistant'
          return (
            <div key={entry.id} className={`agent-message is-${entry.role}`}>
              {entry.steps.length > 0 && (
                <ul className="agent-steps">
                  {entry.steps.map((step) => (
                    <li key={step.id} className={`is-${step.status}`}>
                      <i aria-hidden="true">{step.status === 'done' ? '✓' : step.status === 'failed' ? '!' : ''}</i>
                      {STEP_LABELS[step.name] ?? step.name}
                      {step.status === 'failed' && <span> (retrying or skipped)</span>}
                      {step.status === 'stopped' && <span> (interrupted)</span>}
                    </li>
                  ))}
                </ul>
              )}
              {entry.text && <p>{entry.text}</p>}
              {entry.error && <p className="agent-error">{entry.error}</p>}
              {working && !entry.text && <span className="agent-thinking" aria-label="Working" />}
            </div>
          )
        })}
      </div>

      <form
        className="agent-composer"
        onSubmit={(event) => {
          event.preventDefault()
          submit(draft)
        }}
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={ready ? 'Ask the assistant…' : 'No model connected'}
          aria-label="Message the assistant"
          rows={2}
          disabled={!ready}
        />
        {busy ? (
          <button type="button" onClick={chat.stop}>
            Stop
          </button>
        ) : (
          <button type="submit" disabled={!ready || draft.trim() === ''}>
            Send
          </button>
        )}
      </form>
      {ready && (
        <p className="agent-footnote">
          {onPlan && (
            <>
              Using ChatGPT plan ·{' '}
              <a href={USAGE_URL} target="_blank" rel="noreferrer">
                Manage usage
              </a>
              .{' '}
            </>
          )}
          Chart data and your messages go to your model provider. Not financial advice.
        </p>
      )}
    </aside>
  )
}
