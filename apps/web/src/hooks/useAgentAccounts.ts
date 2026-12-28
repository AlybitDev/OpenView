import type { AgentAccounts, AgentProviderId } from '@openview/shared'
import { useCallback, useEffect, useState } from 'react'
import { latestOnly } from '../lib/latest'

const WAIT_POLL_MS = 2000

export interface AgentAccountsState {
  accounts: AgentAccounts | null
  error: string | null
  /** Asks the server again. */
  reload(): void
  /** `newAccount` registers another ChatGPT account. */
  signIn(newAccount?: boolean): void
  /** For a browser on another machine, where the redirect cannot reach the server. */
  finish(url: string): void
  signOut(): void
  use(provider: AgentProviderId, model?: string): void
}

const message = (failure: unknown): string => (failure instanceof Error ? failure.message : 'That did not work.')

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    path,
    body === undefined
      ? undefined
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
  )
  if (!response.ok) {
    const failure = (await response.json().catch(() => null)) as { message?: string } | null
    throw new Error(failure?.message ?? `The server answered ${response.status}`)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}

/**
 * The sign-ins behind the assistant panel. It lives with the chat, so closing
 * the panel does not forget a sign-in in progress. `onChange` runs when what
 * answers may differ.
 */
export function useAgentAccounts(onChange: () => void): AgentAccountsState {
  const [accounts, setAccounts] = useState<AgentAccounts | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [newest] = useState(latestOnly)

  const reload = useCallback(() => {
    const current = newest()
    void request<AgentAccounts>('/api/agent/accounts').then(
      (next) => {
        if (!current()) return
        setAccounts(next)
        setLoadError(null)
      },
      (failure: unknown) => {
        if (current()) setLoadError(message(failure))
      },
    )
  }, [newest])

  // Reloaded even after a failure: part of the action may have happened.
  const run = useCallback(
    (work: () => Promise<unknown>) => {
      setActionError(null)
      void work()
        .catch((failure: unknown) => setActionError(message(failure)))
        .finally(() => {
          reload()
          onChange()
        })
    },
    [reload, onChange],
  )

  const pending = accounts?.chatgpt.pending === true
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(reload, WAIT_POLL_MS)
    return () => clearInterval(timer)
  }, [pending, reload])

  // A sign-in that finished elsewhere changes what answers.
  const answering = accounts ? `${accounts.active} ${accounts.chatgpt.email} ${accounts.chatgpt.model}` : null
  useEffect(() => {
    if (answering !== null) onChange()
  }, [answering, onChange])

  return {
    accounts,
    error: actionError ?? loadError,
    reload,
    signIn(newAccount = false) {
      // Opened at once, or the browser would treat it as an unwanted popup.
      const tab = window.open('', '_blank')
      if (tab) tab.opener = null
      run(async () => {
        try {
          const { url } = await request<{ url: string }>('/api/agent/chatgpt/start', { newAccount })
          if (tab) tab.location.href = url
          else window.location.assign(url)
        } catch (failure) {
          tab?.close()
          throw failure
        }
      })
    },
    finish: (url) => run(() => request('/api/agent/chatgpt/finish', { url: url.trim() })),
    signOut: () => run(() => request('/api/agent/chatgpt/sign-out', {})),
    use: (provider, model) => run(() => request('/api/agent/accounts/use', { provider, model })),
  }
}
