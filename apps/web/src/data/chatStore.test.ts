import { describe, expect, it } from 'vitest'
import type { ChatEntry } from '../hooks/useAgentChat'
import { createChatStore, MAX_CHATS } from './chatStore'

function memory(limit = Infinity) {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > limit) throw new Error('full')
      items.set(key, value)
    },
  }
}

const said = (text: string): ChatEntry[] => [{ id: 1, role: 'user', text, steps: [] }]

describe('the chat store', () => {
  it('keeps the newest first and does not move a chat that was only looked at', () => {
    let time = 0
    const store = createChatStore(memory(), () => (time += 1))
    store.save('a', said('first'))
    store.save('b', said('second'))
    store.save('a', said('first'))
    expect(store.list().map((chat) => chat.title)).toEqual(['second', 'first'])
    store.remove('b')
    expect(store.list().map((chat) => chat.id)).toEqual(['a'])
  })

  it('holds a limited number, and drops the oldest when storage is full', () => {
    const store = createChatStore(memory())
    for (let i = 0; i <= MAX_CHATS; i += 1) store.save(`c${i}`, said('hi'))
    expect(store.list()).toHaveLength(MAX_CHATS)

    const small = createChatStore(memory(250))
    small.save('old', said('x'.repeat(50)))
    small.save('new', said('y'.repeat(50)))
    expect(small.list().map((chat) => chat.id)).toEqual(['new'])
  })

  it('ignores what it cannot read', () => {
    const storage = memory()
    storage.setItem('openview:chats', '[{"id":1},null]')
    expect(createChatStore(storage).list()).toEqual([])
  })

  it('keeps what is saved when the newest chat alone is too big', () => {
    const store = createChatStore(memory(300))
    store.save('old', said('hi'))
    store.save('huge', said('x'.repeat(500)))
    expect(store.list().map((chat) => chat.id)).toEqual(['old'])
    store.remove('old')
    expect(store.list()).toEqual([])
  })

  it('keeps chats for the session without storage, and says when they change', () => {
    const store = createChatStore(null)
    let told = 0
    store.subscribe(() => (told += 1))
    const before = store.list()
    store.save('a', said('hello'))
    expect(store.list()).not.toBe(before)
    expect(store.list()).toBe(store.list())
    expect([store.list().length, told]).toEqual([1, 1])
  })
})

