import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import type { Change, Reverted } from '../data/agentUndo'
import type { Pointed } from '../data/pointing'
import type { AgentChat } from '../hooks/useAgentChat'
import { AgentAccounts, USAGE_URL } from './AgentAccounts'
import { AgentHistory } from './AgentHistory'
import { AgentReply } from './AgentReply'
import { Icon } from './Icon'
import './SidePanel.css'
import './AgentPanel.css'

interface AgentPanelProps {
  /** Dock width in pixels, driven by the resizer. */
  width?: number
  chat: AgentChat
  onUndo: (changes: readonly Change[]) => Reverted
  /** Showing the assistant a stretch of candles or a drawing. */
  pointing: { value: Pointed | null; picking: boolean; toggle(): void; clear(): void }
  onClose: () => void
}

const SUGGESTIONS = [
  'Open 4 charts: BTC, ETH, SOL and BNB on 1h',
  'Find support and resistance and draw them',
  'Test: buy when RSI drops below 30, sell above 60',
  'Replay this chart at 2x speed',
]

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
export function AgentPanel({ width, chat, onUndo, pointing, onClose }: AgentPanelProps): ReactElement {
  const [draft, setDraft] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const { status, entries, busy } = chat
  /** Follow new text only while the reader is at the bottom. */
  const following = useRef(true)
  const ready = status?.enabled === true
  const [choosing, setChoosing] = useState(false)
  const [browsing, setBrowsing] = useState(false)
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
    setBrowsing(false)
    following.current = true
    chat.send(text, pointing.value ?? undefined)
    pointing.clear()
    setDraft('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    submit(draft)
  }

  return (
    <aside className={`side-panel agent-panel${pointing.picking ? ' is-picking' : ''}`} aria-label="Assistant" style={width === undefined ? undefined : { flexBasis: width }}>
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
            onClick={() => {
              setBrowsing(false)
              setChoosing((open) => !open)
            }}
          >
            <Icon name="settings" size={18} />
          </button>
          <button
            type="button"
            className="panel-icon"
            title="Chat history"
            aria-label="Chat history"
            aria-pressed={browsing}
            onClick={() => {
              setChoosing(false)
              setBrowsing((open) => !open)
            }}
          >
            <Icon name="clock" size={18} />
          </button>
          <button
            type="button"
            className="panel-icon"
            title="New chat"
            aria-label="New chat"
            onClick={() => {
              setBrowsing(false)
              chat.clear()
            }}
          >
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

        {browsing && (
          <AgentHistory
            chats={chat.saved}
            current={chat.chatId}
            onOpen={(id) => {
              following.current = true
              setBrowsing(false)
              chat.open(id)
            }}
            onRemove={chat.remove}
          />
        )}

        {onPlan && !welcomed && !browsing && (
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

        {ready && !showAccounts && !browsing && entries.length === 0 && (
          <div className="agent-empty">
            <h3>Trade ideas, on the chart</h3>
            <p>Ask for anything you could do by hand. You keep control: what an answer changes on screen can be undone. Paper trades cannot.</p>
            {SUGGESTIONS.map((suggestion) => (
              <button key={suggestion} type="button" className="agent-suggestion" onClick={() => submit(suggestion)}>
                {suggestion}
              </button>
            ))}
          </div>
        )}

        {!choosing &&
          !browsing &&
          entries.map((entry, i) =>
            entry.role === 'assistant' ? (
              <AgentReply
                key={entry.id}
                entry={entry}
                working={busy && i === entries.length - 1}
                onUndo={() => entry.changes && chat.markUndone(entry.id, onUndo(entry.changes))}
              />
            ) : (
              <div key={entry.id} className="agent-message is-user">
                {entry.about && <span className="agent-about">{entry.about.label}</span>}
                <p>{entry.text}</p>
              </div>
            ),
          )}
      </div>

      <form
        className="agent-composer"
        onSubmit={(event) => {
          event.preventDefault()
          submit(draft)
        }}
      >
        {pointing.value && (
          <div className="agent-about agent-pointed">
            <Icon name="target" size={14} />
            <span>{pointing.value.label}</span>
            <button type="button" aria-label="Forget what was pointed at" title="Remove" onClick={pointing.clear}>
              <Icon name="close" size={12} />
            </button>
          </div>
        )}
        <button
          type="button"
          className="agent-point"
          title="Point at the chart"
          aria-label="Point at the chart"
          aria-pressed={pointing.picking}
          disabled={!ready}
          onClick={pointing.toggle}
        >
          <Icon name="target" size={18} />
        </button>
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={ready ? pointing.value ? 'Ask about it…' : 'Ask the assistant…' : 'No model connected'}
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
