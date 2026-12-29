import type { AgentReply, AgentRequest } from '@openview/shared'
import { useCallback, useEffect, useRef } from 'react'
import { runAgentCommand, type AgentChart } from '../data/agentCommands'
import { settle } from '../data/agentSettle'
import { changeJournal, diffSnapshots, revertChanges, takeSnapshot, type Change, type Reverted } from '../data/agentUndo'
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

const READS = new Set(['get_chart', 'list_tools', 'list_drawings', 'get_workspace', 'search_symbols', 'list_indicators', 'get_paper'])
/**
 * Keeps this tab connected to the assistant and runs what it asks for. Returns
 * the way to take back what a reply changed.
 */
export function useAgentBridge(chart: AgentChart, app: AgentApp): (changes: readonly Change[]) => Reverted {
  const latest = useRef({ chart, app })
  useEffect(() => {
    latest.current = { chart, app }
  })

  useEffect(() => {
    const client = AGENT_CLIENT_ID
    const source = new EventSource(`/api/agent/stream?client=${client}&v=8`)
    // With several tabs, commands go to the one the user touched last.
    const focus = () => post('/api/agent/focus', { client })
    source.onopen = () => {
      if (document.hasFocus()) focus()
    }
    source.onmessage = async (event: MessageEvent<string>) => {
      const { id, command } = JSON.parse(event.data) as AgentRequest
      let reply: AgentReply
      const action = command.type === 'workspace' ? command.action : command.type
      const before = !READS.has(action) && changeJournal.recording() ? takeSnapshot(latest.current.app) : null
      try {
        const { chart: view, app: state } = latest.current
        const workspace = command.type === 'workspace'
        let result = workspace
          ? runWorkspaceAction(command.action, command.args, state)
          : runAgentCommand(command, view)
        if (!READS.has(action)) {
          result = await settle(result, () => latest.current.chart.ready?.() !== false)
        }
        reply = { id, ok: true, result }
      } catch (error) {
        reply = { id, ok: false, error: error instanceof Error ? error.message : 'The chart failed' }
      }
      // A command that failed part way may still have changed something.
      if (before) changeJournal.note(diffSnapshots(before, takeSnapshot(latest.current.app)))
      post('/api/agent/reply', reply)
    }
    window.addEventListener('focus', focus)
    return () => {
      window.removeEventListener('focus', focus)
      source.close()
    }
  }, [])

  return useCallback((changes) => revertChanges(latest.current.app, changes), [])
}
