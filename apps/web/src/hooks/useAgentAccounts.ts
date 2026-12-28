import type { AgentAccounts, AgentProviderId } from '@openview/shared'
import { useCallback, useEffect, useState } from 'react'

const WAIT_POLL_MS = 2000

export interface AgentAccountsState {
  accounts: AgentAccounts | null
  error: string | null
  /** A ChatGPT sign-in page is open and not finished yet. */
  waiting: boolean
  /** `newAccount` registers another ChatGPT account. */
  signIn(newAccount?: boolean): void
  /** For a browser on another machine, where the redirect cannot reach the server. */
  finish(url: string): void
  signOut(): void
  use(provider: AgentProviderId, model?: string): void
}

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

/** The sign-ins behind the assistant panel; `onChange` runs when what answers may differ. */
export function useAgentAccounts(onChange: () => void): AgentAccountsState {
  const [accounts, setAccounts] = useState<AgentAccounts | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)

  const load = useCallback(async () => {
    const next = await request<AgentAccounts>('/api/agent/accounts')
    setAccounts(next)
    return next
  }, [])

  const run = useCallback(
    (work: () => Promise<unknown>) => {
      setError(null)
      void work()
        .then(load)
        .then(onChange)
        .catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'That did not work.'))
    },
    [load, onChange],
  )

  useEffect(() => {
    void request<AgentAccounts>('/api/agent/accounts').then(setAccounts, (failure: unknown) =>
      setError(failure instanceof Error ? failure.message : 'Unavailable.'),
    )
  }, [])

  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => {
      void load()
        .then((next) => {
          if (next.chatgpt.email === null && next.chatgpt.problem === null) return
          setWaiting(false)
          onChange()
        })
        .catch(() => {})
    }, WAIT_POLL_MS)
    return () => clearInterval(timer)
  }, [waiting, load, onChange])

  return {
    accounts,
    error,
    waiting,
    signIn(newAccount = false) {
      // Opened at once, or the browser would treat it as an unwanted popup.
      const tab = window.open('', '_blank')
      if (tab) tab.opener = null
      run(async () => {
        try {
          const { url } = await request<{ url: string }>('/api/agent/chatgpt/start', { newAccount })
          setWaiting(true)
          if (tab) tab.location.href = url
          else window.location.assign(url)
        } catch (failure) {
          tab?.close()
          throw failure
        }
      })
    },
    finish: (url) =>
      run(async () => {
        await request('/api/agent/chatgpt/finish', { url: url.trim() })
        setWaiting(false)
      }),
    signOut: () => {
      setWaiting(false)
      run(() => request('/api/agent/chatgpt/sign-out', {}))
    },
    use: (provider, model) => run(() => request('/api/agent/accounts/use', { provider, model })),
  }
}
