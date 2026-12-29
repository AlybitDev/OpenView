import { useEffect, useRef, type ReactElement } from 'react'
import type { SavedChat } from '../data/chatStore'
import { Icon } from './Icon'

interface AgentHistoryProps {
  chats: SavedChat[]
  current: string
  onOpen: (id: string) => void
  onRemove: (id: string) => void
}

const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Earlier conversations, newest first. */
export function AgentHistory({ chats, current, onOpen, onRemove }: AgentHistoryProps): ReactElement {
  const list = useRef<HTMLUListElement>(null)
  const empty = useRef<HTMLParagraphElement>(null)
  /** The row just deleted, whose place takes the focus. */
  const removed = useRef<number | null>(null)

  useEffect(() => {
    if (removed.current === null) return
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>('[data-delete]')
    const next = buttons?.[Math.min(removed.current, buttons.length - 1)]
    removed.current = null
    if (next) next.focus()
    else empty.current?.focus()
  }, [chats])

  if (chats.length === 0) {
    return (
      <p className="agent-worked" ref={empty} tabIndex={-1}>
        No saved chats yet.
      </p>
    )
  }
  return (
    <ul className="agent-history" ref={list} aria-label="Saved chats">
      {chats.map((chat, i) => (
        <li key={chat.id} className={chat.id === current ? 'is-current' : undefined}>
          <button type="button" onClick={() => onOpen(chat.id)}>
            <span>{chat.title}</span>
            <small>{when.format(chat.updatedAt)}</small>
          </button>
          <button
            type="button"
            className="panel-icon"
            data-delete
            title="Delete chat"
            aria-label={`Delete chat: ${chat.title}`}
            onClick={() => {
              removed.current = i
              onRemove(chat.id)
            }}
          >
            <Icon name="trash" size={16} />
          </button>
        </li>
      ))}
    </ul>
  )
}
