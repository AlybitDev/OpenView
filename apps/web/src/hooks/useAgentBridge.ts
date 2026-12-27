import type { AgentReply, AgentRequest } from '@openview/shared'
import { useEffect, useRef } from 'react'
import { runAgentCommand, type AgentChart } from '../data/agentCommands'
import { runWorkspaceAction, type AgentApp } from '../data/agentWorkspace'

const post = (path: string, body: unknown) =>
  // A lost reply surfaces to the assistant as a timeout; nothing to do here.
  void fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {})

/** Names this tab, so a chat's actions land on the screen it was typed in. */
export const AGENT_CLIENT_ID = Math.random().toString(36).slice(2)

const READS = new Set(['get_chart', 'list_tools', 'list_drawings', 'get_workspace', 'search_symbols'])
const LOAD_WAIT_MS = 6000

const pause = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

/** Keeps this tab connected to the assistant and runs what it asks for. */
export function useAgentBridge(chart: AgentChart, app: AgentApp): void {
  const latest = useRef({ chart, app })
  useEffect(() => {
    latest.current = { chart, app }
  })

  useEffect(() => {
    const client = AGENT_CLIENT_ID
    const source = new EventSource(`/api/agent/stream?client=${client}&v=2`)
    // With several tabs, commands go to the one the user touched last.
    const focus = () => post('/api/agent/focus', { client })
    source.onopen = () => {
      if (document.hasFocus()) focus()
    }
    source.onmessage = async (event: MessageEvent<string>) => {
      const { id, command } = JSON.parse(event.data) as AgentRequest
      let reply: AgentReply
      try {
        const { chart: view, app: state } = latest.current
        const workspace = command.type === 'workspace'
        let result = workspace
          ? runWorkspaceAction(command.action, command.args, state)
          : runAgentCommand(command, view)
        // Answer once the screen shows the change, so the next step can rely on it.
        if (!READS.has(workspace ? command.action : command.type)) {
          await pause(60)
          const deadline = Date.now() + LOAD_WAIT_MS
          while (latest.current.chart.ready?.() === false && Date.now() < deadline) await pause(100)
          // The change was made, but say so if the data is still on its way.
          if (latest.current.chart.ready?.() === false) result = { ...(result as object), loaded: false }
        }
        reply = { id, ok: true, result }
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
