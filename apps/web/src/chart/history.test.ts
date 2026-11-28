import { describe, expect, it } from 'vitest'
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory } from './history.ts'

describe('history', () => {
  it('starts with a single state and nothing to undo', () => {
    const history = createHistory(['a'])

    expect(history.present).toEqual(['a'])
    expect(canUndo(history)).toBe(false)
    expect(canRedo(history)).toBe(false)
  })

  it('walks back and forward', () => {
    let history = createHistory(0)
    history = pushHistory(history, 1)
    history = pushHistory(history, 2)

    history = undoHistory(history)
    expect(history.present).toBe(1)
    expect(canRedo(history)).toBe(true)

    history = undoHistory(history)
    expect(history.present).toBe(0)

    history = redoHistory(history)
    expect(history.present).toBe(1)
  })

  it('drops the redo branch on a new change', () => {
    let history = createHistory(0)
    history = pushHistory(history, 1)
    history = undoHistory(history)
    history = pushHistory(history, 9)

    expect(history.present).toBe(9)
    expect(canRedo(history)).toBe(false)
  })

  it('is a no-op at either end', () => {
    const start = createHistory('only')
    expect(undoHistory(start)).toBe(start)
    expect(redoHistory(start)).toBe(start)
  })

  it('keeps only the most recent `limit` states', () => {
    let history = createHistory(0)
    for (let value = 1; value <= 10; value += 1) {
      history = pushHistory(history, value, 3)
    }

    expect(history.past).toEqual([7, 8, 9])
    expect(history.present).toBe(10)
  })
})
