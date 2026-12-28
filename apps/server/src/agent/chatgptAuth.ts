/**
 * Sign in with ChatGPT for open-source, locally run apps:
 * https://developers.openai.com/siwc/token-sharing-open-source
 *
 * OAuth with PKCE and a loopback callback. Tokens stay on this server, in a file
 * only its owner can read, and are never sent to the browser or logged.
 */
import { createHash, createPublicKey, randomBytes, randomUUID, verify, type webcrypto } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { Store } from './store.ts'

const ISSUER = 'https://auth.openai.com'
const AUTHORIZE_URL = `${ISSUER}/api/accounts/authorize`
const TOKEN_URL = `${ISSUER}/api/accounts/oauth/token`
const DISCOVERY_URL = `${ISSUER}/.well-known/openid-configuration`
export const RESOURCE = 'https://api.openai.com/v1'
const PLAN_SCOPE = 'chatgpt.tokens.use.direct'
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`
const CALLBACK_PATH = '/auth/callback'
const CALLBACK_PORT = 1455
const PENDING_MS = 10 * 60_000
const EARLY_MS = 60_000

export interface ChatGptAccount {
  email: string
  subject: string
  /** Issued to this user at first sign-in and reused afterwards. */
  clientId: string
  idToken: string
  accessToken: string
  refreshToken: string
  expiresAt: number
}

interface Pending {
  state: string
  nonce: string
  verifier: string
  redirectUri: string
  clientId: string | undefined
  server: Server
  timer: NodeJS.Timeout
}

interface TokenReply {
  access_token?: string
  refresh_token?: string
  id_token?: string
  expires_in?: number
  scope?: string
  error?: string | { code?: string }
}

export interface ChatGptAuth {
  account(): ChatGptAccount | undefined
  /** True while a sign-in is waiting for its redirect. */
  pending(): boolean
  /** Why the last sign-in failed, for the panel to show. */
  problem(): string | undefined
  /**
   * Starts listening for the redirect and returns the page to open. A different
   * ChatGPT account needs its own registration, hence `newAccount`.
   */
  start(newAccount?: boolean): Promise<string>
  /**
   * Completes a sign-in from the redirect address. The listener calls this; the
   * user pastes the address when their browser runs on another machine.
   */
  finish(callbackUrl: string): Promise<void>
  /**
   * A token that is good for at least another minute. With `owner`, only while
   * that account is still the one signed in.
   */
  accessToken(owner?: string): Promise<string>
  signOut(): Promise<void>
  close(): void
}

/** Tells one signed-in account from another. */
export const accountKey = (account: ChatGptAccount): string => `${account.clientId}:${account.subject}`

const random = () => randomBytes(32).toString('base64url')
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>

export function chatGptAuth(options: { store: Store; send?: typeof fetch; port?: number }): ChatGptAuth {
  const { store, send = fetch, port = CALLBACK_PORT } = options
  let pending: Pending | undefined
  let lastProblem: string | undefined
  let refreshing: { token: string; promise: Promise<string> } | undefined
  /** Moves on at every new sign-in and sign-out; older completions are void. */
  let generation = 0
  let starting: Promise<unknown> = Promise.resolve()

  function stopWaiting(): void {
    if (!pending) return
    clearTimeout(pending.timer)
    pending.server.close()
    pending = undefined
  }

  async function token(params: Record<string, string>): Promise<TokenReply & { status: number }> {
    const response = await send(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...params, resource: RESOURCE }).toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    })
    const body = (await response.json().catch(() => ({}))) as TokenReply
    return { ...body, status: response.status }
  }

  async function getJson(url: string): Promise<Record<string, unknown>> {
    const response = await send(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) })
    if (!response.ok) throw new Error('OpenAI could not be reached to check the sign-in.')
    return (await response.json()) as Record<string, unknown>
  }

  /** Checks signature, issuer, audience, expiry and nonce. */
  async function identity(idToken: string, clientId: string, nonce: string) {
    const [head = '', body = '', signature = ''] = idToken.split('.')
    const header = decode(head)
    const { jwks_uri: jwksUri } = await getJson(DISCOVERY_URL)
    const { keys } = await getJson(String(jwksUri))
    const jwk = (keys as (webcrypto.JsonWebKey & { kid?: string })[]).find((key) => key.kid === header.kid)
    const signed =
      header.alg === 'RS256' &&
      jwk !== undefined &&
      verify('RSA-SHA256', Buffer.from(`${head}.${body}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(signature, 'base64url'))
    const claims = decode(body)
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    if (
      !signed ||
      claims.iss !== ISSUER ||
      !audience.includes(clientId) ||
      !(Number(claims.exp) * 1000 > Date.now()) ||
      claims.nonce !== nonce ||
      typeof claims.sub !== 'string'
    ) {
      throw new Error('The sign-in could not be verified. Please try again.')
    }
    return { subject: claims.sub, email: typeof claims.email === 'string' ? claims.email : 'ChatGPT account' }
  }

  async function finish(callbackUrl: string): Promise<void> {
    const attempt = pending
    if (!attempt) throw new Error('No sign-in is waiting. Start again.')
    let query: URLSearchParams
    try {
      query = new URL(callbackUrl).searchParams
    } catch {
      throw new Error('That is not the address the sign-in ended on.')
    }
    // Checked first, so a stray request cannot cancel the real attempt.
    if (query.get('state') !== attempt.state) throw new Error('That address belongs to another sign-in attempt.')
    stopWaiting()
    const mine = generation
    if (query.has('error')) throw new Error('The sign-in was declined.')
    const issued = query.get('client_id') ?? undefined
    if (attempt.clientId && issued && issued !== attempt.clientId) throw new Error('OpenAI answered for another client.')
    const clientId = attempt.clientId ?? issued
    const code = query.get('code')
    if (!clientId || !code) throw new Error('OpenAI did not finish registering OpenView.')
    const reply = await token({
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: attempt.verifier,
      redirect_uri: attempt.redirectUri,
    })
    if (!reply.access_token || !reply.refresh_token || !reply.id_token) throw new Error('OpenAI refused the sign-in code.')
    const who = await identity(reply.id_token, clientId, attempt.nonce)
    if (!reply.scope?.split(' ').includes(PLAN_SCOPE)) {
      throw new Error('Signed in, but using your ChatGPT plan was not allowed. Sign in again and allow it.')
    }
    // Signed out, or started over, while OpenAI was answering.
    if (mine !== generation) {
      await revoke(clientId, reply.refresh_token).catch(() => {})
      throw new Error('That sign-in was cancelled.')
    }
    store.update((data) => ({
      ...data,
      // Kept only once OpenAI and the ID token have accepted it.
      chatgptClientId: clientId,
      provider: 'chatgpt',
      chatgpt: {
        ...who,
        clientId,
        idToken: reply.id_token as string,
        accessToken: reply.access_token as string,
        refreshToken: reply.refresh_token as string,
        expiresAt: Date.now() + (reply.expires_in ?? 3600) * 1000,
      },
    }))
    lastProblem = undefined
  }

  async function revoke(clientId: string, refreshToken: string): Promise<void> {
    const { revocation_endpoint: endpoint } = await getJson(DISCOVERY_URL)
    const response = await send(String(endpoint), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: refreshToken, token_type_hint: 'refresh_token', client_id: clientId }).toString(),
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error('refused')
  }

  async function refresh(account: ChatGptAccount): Promise<string> {
    const reply = await token({
      grant_type: 'refresh_token',
      client_id: account.clientId,
      refresh_token: account.refreshToken,
    })
    // Signed out, or in as someone else, while this was on its way.
    if (store.read().chatgpt?.refreshToken !== account.refreshToken) {
      // The replacement it just got would otherwise stay alive unseen.
      if (reply.refresh_token) await revoke(account.clientId, reply.refresh_token).catch(() => {})
      throw new Error('The ChatGPT sign-in changed.')
    }
    if (!reply.access_token || !reply.refresh_token) {
      const code = typeof reply.error === 'string' ? reply.error : (reply.error?.code ?? '')
      if (/invalid_grant|invalid_refresh_token|expired|invalidated|reused|refresh_token_invalid/.test(code)) {
        store.update(({ chatgpt: _ended, ...data }) => data)
        throw new Error('Your ChatGPT sign-in has ended. Sign in again.')
      }
      throw new Error(`ChatGPT could not be reached (${reply.status}). Try again shortly.`)
    }
    const accessToken = reply.access_token
    store.update((data) => ({
      ...data,
      chatgpt: {
        ...account,
        accessToken,
        refreshToken: reply.refresh_token as string,
        idToken: reply.id_token ?? account.idToken,
        expiresAt: Date.now() + (reply.expires_in ?? 3600) * 1000,
      },
    }))
    return accessToken
  }

  async function listenFor(newAccount: boolean): Promise<string> {
    stopWaiting()
    generation += 1
    lastProblem = undefined
      const server = createServer((request, response) => {
        let url: URL
        try {
          url = new URL(request.url ?? '/', 'http://127.0.0.1')
        } catch {
          return void response.writeHead(400).end()
        }
        if (url.pathname !== CALLBACK_PATH) return void response.writeHead(404).end()
        const done = (message: string) => {
          response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' })
          response.end(message)
        }
        complete(url.href).then(
          () => done('Signed in. You can close this tab and go back to OpenView.'),
          (error: unknown) => done(error instanceof Error ? error.message : 'The sign-in failed.'),
        )
      })
      const listen = (on: number) =>
        new Promise<void>((resolve, reject) => {
          server.once('error', reject)
          server.listen(on, '127.0.0.1', () => {
            server.off('error', reject)
            resolve()
          })
        })
      // Another tool may hold the usual port; OpenAI accepts any.
      await listen(port).catch(() => listen(0))
      const address = server.address()
      const redirectUri = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : port}${CALLBACK_PATH}`

      try {
      const stored = store.read()
      const hostId = stored.hostId ?? `urn:uuid:${randomUUID()}`
      store.update((data) => ({ ...data, hostId }))
      const clientId = newAccount ? undefined : stored.chatgptClientId
      const attempt = { state: random(), nonce: random(), verifier: random(), redirectUri, clientId, server }
      const timer = setTimeout(stopWaiting, PENDING_MS)
      timer.unref()
      pending = { ...attempt, timer }

      const url = new URL(AUTHORIZE_URL)
      url.search = new URLSearchParams({
        client_id: clientId ?? 'dynamic_agent_client',
        ...(clientId ? {} : { agent_name_hint: 'OpenView' }),
        ext_agent_host_id: hostId,
        response_type: 'code',
        redirect_uri: redirectUri,
        scope: SCOPES,
        resource: RESOURCE,
        state: attempt.state,
        nonce: attempt.nonce,
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
      }).toString()
      return url.href
      } catch (error) {
        server.close()
        throw error
      }
  }

  async function complete(callbackUrl: string): Promise<void> {
    try {
      await finish(callbackUrl)
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : 'The sign-in failed.'
      throw error
    }
  }

  return {
    account: () => store.read().chatgpt,
    pending: () => pending !== undefined,
    problem: () => lastProblem,
    finish: complete,
    start(newAccount = false) {
      // One at a time, or a second start would orphan the first one's listener.
      const next = starting.then(() => listenFor(newAccount))
      starting = next.catch(() => {})
      return next
    },
    async accessToken(owner) {
      const account = store.read().chatgpt
      if (!account) throw new Error('Sign in with ChatGPT first.')
      if (owner !== undefined && accountKey(account) !== owner) {
        throw new Error('The ChatGPT account changed during this chat. Send your message again.')
      }
      if (account.expiresAt - EARLY_MS > Date.now()) return account.accessToken
      // The refresh token changes on use, so only one request may spend it.
      if (refreshing?.token !== account.refreshToken) {
        const promise = refresh(account).finally(() => {
          if (refreshing?.promise === promise) refreshing = undefined
        })
        refreshing = { token: account.refreshToken, promise }
      }
      return refreshing.promise
    },
    async signOut() {
      stopWaiting()
      generation += 1
      const account = store.read().chatgpt
      store.update(({ chatgpt: _gone, ...data }) => data)
      if (!account) return
      try {
        await revoke(account.clientId, account.refreshToken)
      } catch {
        throw new Error('Signed out here, but OpenAI did not confirm it. You can disconnect OpenView in ChatGPT settings.')
      }
    },
    close() {
      generation += 1
      stopWaiting()
    },
  }
}
