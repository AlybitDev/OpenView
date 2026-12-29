import { useState, type ReactElement } from 'react'
import type { SavedChat } from '../data/chatStore'
import { Icon } from './Icon'

interface AgentHistoryProps {
  load: () => SavedChat[]
  current: string
  onOpen: (id: string) => void
  onRemove: (id: string) => void
}

const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Earlier conversations, newest first. */
export function AgentHistory({ load, current, onOpen, onRemove }: AgentHistoryProps): ReactElement {
  const [chats, setChats] = useState(load)
  if (chats.length === 0) return <p className="agent-worked">No saved chats yet.</p>
  return (
    <ul className="agent-history" aria-label="Saved chats">
      {chats.map((chat) => (
        <li key={chat.id} className={chat.id === current ? 'is-current' : undefined}>
          <button type="button" onClick={() => onOpen(chat.id)}>
            <span>{chat.title}</span>
            <small>{when.format(chat.updatedAt)}</small>
          </button>
          <button
            type="button"
            className="panel-icon"
            title="Delete chat"
            aria-label={`Delete chat: ${chat.title}`}
            onClick={() => {
              onRemove(chat.id)
              setChats((list) => list.filter((other) => other.id !== chat.id))
            }}
          >
            <Icon name="trash" size={16} />
          </button>
        </li>
      ))}
    </ul>
  )
}
