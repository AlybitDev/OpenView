/**
 * The assistant's settings and sign-in, in one file only its owner can read.
 * Kept outside the repository, so it cannot be committed.
 */
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { ChatGptAccount } from './chatgptAuth.ts'

export interface Stored {
  /** Identifies this installation to OpenAI; not a secret. */
  hostId?: string
  /** Survives signing out, so signing in again does not register anew. */
  chatgptClientId?: string
  chatgpt?: ChatGptAccount
  chatgptModel?: string
  /** What the panel was last told to use. */
  provider?: 'chatgpt' | 'claude-code'
}

export interface Store {
  read(): Stored
  update(change: (data: Stored) => Stored): void
}

export function fileStore(env: NodeJS.ProcessEnv = process.env): Store {
  const path = join(env.OPENVIEW_HOME || join(homedir(), '.config', 'openview'), 'assistant.json')
  const read = (): Stored => {
    try {
      return JSON.parse(readFileSync(path, 'utf8')) as Stored
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
      // Overwriting a file we cannot read would sign the user out for good.
      // The path stays out of the message: it can reach the browser.
      throw new Error('The assistant settings file cannot be read.')
    }
  }
  return {
    read,
    update(change) {
      const next = change(read())
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
        const temporary = `${path}.${process.pid}.tmp`
        writeFileSync(temporary, JSON.stringify(next, null, 2), { mode: 0o600 })
        chmodSync(temporary, 0o600)
        renameSync(temporary, path)
      } catch {
        throw new Error('The assistant settings file cannot be written.')
      }
    },
  }
}
