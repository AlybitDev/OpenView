import { describe, expect, it } from 'vitest'
import { applyChatEvent, settleSteps, type ChatEntry } from './useAgentChat'

const empty: ChatEntry = { id: 1, role: 'assistant', text: '', steps: [] }

describe('applyChatEvent', () => {
  it('builds up text and updates a step in place', () => {
    const entry = [
      { type: 'tool', id: 'a', name: 'set_layout', status: 'running' } as const,
      { type: 'tool', id: 'a', name: 'set_layout', status: 'done' } as const,
      { type: 'text', delta: 'Four ' } as const,
      { type: 'text', delta: 'charts.' } as const,
      { type: 'done' } as const,
    ].reduce(applyChatEvent, empty)
    expect(entry.text).toBe('Four charts.')
    expect(entry.steps).toEqual([{ id: 'a', name: 'set_layout', status: 'done' }])
  })

  it('marks a step left running as stopped', () => {
    const running = applyChatEvent(empty, { type: 'tool', id: 'a', name: 'replay', status: 'running' })
    expect(settleSteps(running).steps[0]?.status).toBe('stopped')
  })
})
