import type { AgentReply, AgentRequest } from '@openview/shared'
import { useEffect, useRef } from 'react'
import { runAgentCommand, type AgentChart } from '../data/agentCommands'

const post = (path: string, body: unknown) =>
  // A lost reply surfaces to the assistant as a timeout; nothing to do here.
  void fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {})

/** Keeps this tab connected to the assistant and runs what it asks for. */
export function useAgentBridge(chart: AgentChart): void {
  const chartRef = useRef(chart)
  useEffect(() => {
    chartRef.current = chart
  })

  useEffect(() => {
    const client = Math.random().toString(36).slice(2)
    const source = new EventSource(`/api/agent/stream?client=${client}`)
    // With several tabs, commands go to the one the user touched last.
    const focus = () => post('/api/agent/focus', { client })
    source.onopen = () => {
      if (document.hasFocus()) focus()
    }
    source.onmessage = (event: MessageEvent<string>) => {
      const { id, command } = JSON.parse(event.data) as AgentRequest
      let reply: AgentReply
      try {
        reply = { id, ok: true, result: runAgentCommand(command, chartRef.current) }
      } catch (error) {
        reply = { id, ok: false, error: error instanceof Error ? error.message : 'The chart failed' }
      }
      post('/api/agent/reply', reply)
    }
    window.addEventListener('focus', focus)
    return () => {
      window.removeEventListener('focus', focus)
      source.close()
    }
  }, [])
}
