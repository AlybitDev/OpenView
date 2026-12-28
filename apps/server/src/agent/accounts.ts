/**
 * Which model answers the panel: the one picked there, or else the one the
 * environment configures.
 */
import { execFile } from 'node:child_process'
import type { AgentAccounts, AgentProviderId } from '@openview/shared'
import { claudeCode } from './claudeCode.ts'
import { chatGptProvider, listModels, type Model } from './chatgpt.ts'
import type { ChatGptAuth } from './chatgptAuth.ts'
import type { ProviderSetup } from './providers.ts'
import type { Store } from './store.ts'

const MODELS_TTL = 10 * 60_000

export interface Accounts {
  setup(): Promise<ProviderSetup>
  overview(): Promise<AgentAccounts>
  /** `local` says the request came from this machine. */
  use(provider: AgentProviderId, model?: string, local?: boolean): Promise<void>
  startChatGpt(newAccount?: boolean): Promise<string>
  finishChatGpt(callbackUrl: string): Promise<void>
  signOutChatGpt(): Promise<void>
  close(): void
}

/** Asks the installed Claude Code whether someone is signed in. */
function claudeStatus(command: string, env: NodeJS.ProcessEnv): Promise<AgentAccounts['claude']> {
  return new Promise((resolve) => {
    execFile(command, ['auth', 'status'], { env, timeout: 10_000 }, (error, stdout) => {
      if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') return resolve({ installed: false, signedIn: false })
      try {
        resolve({ installed: true, signedIn: (JSON.parse(stdout) as { loggedIn?: boolean }).loggedIn === true })
      } catch {
        resolve({ installed: true, signedIn: false })
      }
    })
  })
}

export function createAccounts(options: {
  auth: ChatGptAuth
  store: Store
  /** What the environment configures. */
  fallback: ProviderSetup
  mcpUrl: string
  env?: NodeJS.ProcessEnv
  send?: typeof fetch
  claudeCommand?: string
}): Accounts {
  const { auth, store, fallback, mcpUrl, env = process.env, send = fetch, claudeCommand = 'claude' } = options
  const claude = claudeCode({ mcpUrl, model: env.AGENT_PROVIDER === 'claude-code' ? env.AGENT_MODEL : undefined, env })
  let cached: { subject: string; at: number; models: Model[] } | undefined

  async function models(): Promise<Model[]> {
    const subject = auth.account()?.subject
    if (!subject) return []
    if (cached?.subject !== subject || Date.now() - cached.at > MODELS_TTL) {
      cached = { subject, at: Date.now(), models: await listModels(auth, send) }
    }
    return cached.models
  }

  const chosenModel = (list: Model[]) => {
    const stored = store.read().chatgptModel
    return list.some((model) => model.id === stored) ? stored : list[0]?.id
  }

  async function setup(): Promise<ProviderSetup> {
    let picked: AgentProviderId | undefined
    try {
      picked = store.read().provider
    } catch (error) {
      // A damaged settings file must not take a configured model down with it.
      if (!('reason' in fallback)) return fallback
      return { reason: error instanceof Error ? error.message : 'The settings cannot be read.' }
    }
    if (picked === 'claude-code') return { runner: claude }
    // Signing in is enough when nothing else was set up.
    if (picked === 'chatgpt' || ('reason' in fallback && auth.account())) {
      if (!auth.account()) return { reason: 'Sign in with ChatGPT again.' }
      try {
        const model = chosenModel(await models())
        if (!model) return { reason: 'This ChatGPT account offers no models.' }
        return { provider: chatGptProvider(auth, model, send) }
      } catch (error) {
        return { reason: error instanceof Error ? error.message : 'ChatGPT could not be reached.' }
      }
    }
    return fallback
  }

  return {
    setup,
    async overview() {
      const before = auth.account()?.subject
      const [current, claudeState, list] = await Promise.all([
        setup(),
        claudeStatus(claudeCommand, env),
        models().then(
          (value) => ({ value, error: undefined }),
          (error: unknown) => ({ value: [] as Model[], error: error instanceof Error ? error.message : 'Unavailable' }),
        ),
      ])
      const account = auth.account()
      // Signed in or out while we waited: the parts would not match.
      if (account?.subject !== before) return this.overview()
      return {
        active: 'reason' in current ? null : 'runner' in current ? current.runner.name : current.provider.name,
        claude: claudeState,
        chatgpt: {
          email: account?.email ?? null,
          models: list.value,
          model: chosenModel(list.value) ?? null,
          pending: auth.pending(),
          problem: auth.problem() ?? list.error ?? null,
        },
      }
    },
    async use(provider, model, local = true) {
      if (provider === 'claude-code') {
        if (!mcpUrl) throw new Error('Claude Code needs HOST to be 127.0.0.1 or 0.0.0.0.')
        // Opening the panel to the network does not by itself lend out this login.
        if (!local && env.AGENT_PROVIDER !== 'claude-code') {
          throw new Error('Choose Claude Code from the computer running OpenView, or set AGENT_PROVIDER=claude-code.')
        }
      }
      if (provider === 'chatgpt' && !auth.account()) throw new Error('Sign in with ChatGPT first.')
      if (model && !(await models()).some((candidate) => candidate.id === model)) throw new Error('Unknown model.')
      store.update((data) => ({ ...data, provider, ...(model ? { chatgptModel: model } : {}) }))
    },
    startChatGpt: (newAccount) => auth.start(newAccount),
    finishChatGpt: (callbackUrl) => auth.finish(callbackUrl),
    async signOutChatGpt() {
      cached = undefined
      store.update((data) => ({ ...data, provider: data.provider === 'chatgpt' ? undefined : data.provider }))
      await auth.signOut()
    },
    close: () => auth.close(),
  }
}
