import type { ChatEvent } from '@openview/shared'
import { describe, expect, it } from 'vitest'
import { applyChatEvent, formatDuration, settleSteps, splitReply, type ChatEntry } from './useAgentChat'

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
    expect(entry.steps).toEqual([{ id: 'a', name: 'set_layout', status: 'done', textEnd: 0 }])
  })

  it('marks a step left running as stopped', () => {
    const running = applyChatEvent(empty, { type: 'tool', id: 'a', name: 'replay', status: 'running' })
    expect(settleSteps(running).steps[0]?.status).toBe('stopped')
  })
})

describe('a finished reply', () => {
  const events = [
    { type: 'text', delta: 'Looking first.' },
    { type: 'tool', id: 'a', name: 'get_chart', status: 'running', detail: 'ETHUSDT' },
    { type: 'tool', id: 'a', name: 'get_chart', status: 'done' },
    { type: 'text', delta: 'Now drawing.' },
    { type: 'tool', id: 'b', name: 'draw', status: 'done' },
  ] as const

  it('keeps what was said on the way apart from the answer', () => {
    const entry = [...events, { type: 'text', delta: 'Drawn.' } as const].reduce(applyChatEvent, empty)
    expect(entry.steps[0]?.detail).toBe('ETHUSDT')
    expect(splitReply(entry, false)).toEqual({ notes: ['Looking first.', 'Now drawing.'], answer: 'Drawn.' })
  })

  it('does not hide the last words when it ends on a step', () => {
    const entry = events.reduce(applyChatEvent, empty)
    expect(splitReply(entry, true).answer).toBe('')
    expect(splitReply(entry, false)).toEqual({ notes: ['Looking first.', ''], answer: 'Now drawing.' })
  })

  it('places words said between calls of one turn before the right step', () => {
    const entry = [
      { type: 'text', delta: 'First.Second.' },
      { type: 'tool', id: 'a', name: 'draw', status: 'done', at: 6 },
      { type: 'tool', id: 'b', name: 'draw', status: 'done', at: 13 },
    ].reduce((current, event) => applyChatEvent(current, event as ChatEvent), empty)
    expect(splitReply(entry, true).notes).toEqual(['First.', 'Second.'])
  })

  it('says how long it took', () => {
    expect([formatDuration(200), formatDuration(14_400), formatDuration(125_000)]).toEqual(['1s', '14s', '2m 5s'])
  })
})
