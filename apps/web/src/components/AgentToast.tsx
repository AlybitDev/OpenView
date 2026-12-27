import type { ReactElement } from 'react'
import './AgentToast.css'

/** A short confirmation that the assistant changed the chart. */
export function AgentToast({ message }: { message: string }): ReactElement {
  return (
    <div className="agent-toast" role="status">
      <i aria-hidden="true">✦</i>
      {message}
    </div>
  )
}
