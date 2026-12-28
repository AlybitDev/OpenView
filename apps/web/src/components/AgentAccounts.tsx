import { useState, type ReactElement } from 'react'
import { useAgentAccounts } from '../hooks/useAgentAccounts'
import './AgentAccounts.css'

export const USAGE_URL = 'https://chatgpt.com/settings/usage'

/** Where the assistant's model comes from: sign in, pick, sign out. */
export function AgentAccounts({ onChange }: { onChange: () => void }): ReactElement {
  const { accounts, error, waiting, signIn, finish, signOut, use } = useAgentAccounts(onChange)
  const [address, setAddress] = useState('')

  if (!accounts) return <p className="account-note">{error ?? 'Checking your accounts…'}</p>
  const { chatgpt, claude, active } = accounts
  const problem = error ?? chatgpt.problem

  return (
    <div className="accounts">
      <section className="account" aria-label="ChatGPT">
        <header>
          <h3>ChatGPT</h3>
          {active === 'chatgpt' && <span className="account-badge">In use</span>}
        </header>
        {chatgpt.email === null ? (
          <>
            <p>Use your ChatGPT Plus or Pro plan to answer in OpenView.</p>
            <button type="button" className="account-chatgpt" onClick={() => signIn()}>
              Continue with ChatGPT
            </button>
            <button type="button" className="account-other" onClick={() => signIn(true)}>
              Use a different account
            </button>
            {waiting && (
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  finish(address)
                }}
              >
                <p>
                  Finish in the new tab. If it ends on a page that will not load (OpenView runs on another computer),
                  paste that page’s address here.
                </p>
                <input
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder="http://127.0.0.1:1455/auth/callback?…"
                  aria-label="Address the sign-in ended on"
                />
                <button type="submit" disabled={address.trim() === ''}>
                  Finish sign-in
                </button>
              </form>
            )}
          </>
        ) : (
          <>
            <p>{chatgpt.email}</p>
            {chatgpt.models.length > 0 && (
              <label>
                Model
                <select value={chatgpt.model ?? ''} onChange={(event) => use('chatgpt', event.target.value)}>
                  {chatgpt.models.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="account-actions">
              {active !== 'chatgpt' && (
                <button type="button" onClick={() => use('chatgpt')}>
                  Use ChatGPT
                </button>
              )}
              <a href={USAGE_URL} target="_blank" rel="noreferrer">
                Manage usage
              </a>
              <button type="button" onClick={signOut}>
                Sign out
              </button>
            </div>
          </>
        )}
        {problem && (
          <p className="account-error" role="alert">
            {problem}
          </p>
        )}
      </section>

      <section className="account" aria-label="Claude">
        <header>
          <h3>Claude</h3>
          {active === 'claude-code' && <span className="account-badge">In use</span>}
        </header>
        {claude.installed && claude.signedIn ? (
          <>
            <p>Claude Code is signed in on the computer running OpenView.</p>
            {active !== 'claude-code' && (
              <div className="account-actions">
                <button type="button" onClick={() => use('claude-code')}>
                  Use Claude Code
                </button>
              </div>
            )}
          </>
        ) : (
          <p>
            {claude.installed ? 'On' : 'Install Claude Code on'} the computer running OpenView
            {claude.installed ? ', run ' : ', then run '}
            <code>claude auth login</code>. Anthropic does not let other apps sign you in.
          </p>
        )}
      </section>
      <p className="account-note">Subscriptions are for your own use. API keys go in the server’s .env file.</p>
    </div>
  )
}
