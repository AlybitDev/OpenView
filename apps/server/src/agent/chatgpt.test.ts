import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAccounts } from './accounts.ts'
import { chatGptProvider } from './chatgpt.ts'
import { chatGptAuth, type ChatGptAuth } from './chatgptAuth.ts'
import { fileStore, type Store } from './store.ts'

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...keys.publicKey.export({ format: 'jwk' }), kid: 'k' }
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

function idToken(claims: object): string {
  const body = `${b64({ alg: 'RS256', kid: 'k' })}.${b64(claims)}`
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), keys.privateKey).toString('base64url')}`
}

let home: string
let store: Store
let auth: ChatGptAuth | undefined

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'openview-auth-'))
  store = fileStore({ OPENVIEW_HOME: home })
})
afterEach(async () => {
  auth?.close()
  await rm(home, { recursive: true, force: true })
})

/** OpenAI's endpoints, as documented. `claims` edits the ID token. */
function openai(options: { claims?: object; scope?: string; refreshError?: string } = {}) {
  const asked: { url: string; body: URLSearchParams }[] = []
  let nonce = ''
  let issued = 0
  const send = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    const body = new URLSearchParams(typeof init?.body === 'string' ? init.body : '')
    asked.push({ url, body })
    if (url.endsWith('/openid-configuration')) {
      return Response.json({ jwks_uri: 'https://auth.openai.com/jwks', revocation_endpoint: 'https://auth.openai.com/revoke' })
    }
    if (url.endsWith('/jwks')) return Response.json({ keys: [jwk] })
    if (url.endsWith('/revoke')) return new Response('')
    if (url.endsWith('/v1/models')) {
      return Response.json({ models: [{ slug: 'm1', display_name: 'One', visibility: 'list' }, { slug: 'hidden' }] })
    }
    if (body.get('grant_type') === 'refresh_token' && options.refreshError) {
      return Response.json({ error: options.refreshError }, { status: 400 })
    }
    issued += 1
    return Response.json({
      access_token: `access-${issued}`,
      refresh_token: `refresh-${issued}`,
      id_token: idToken({ iss: 'https://auth.openai.com', aud: 'oaiapp_1', exp: Date.now() / 1000 + 60, sub: 'u1', email: 'a@b.c', nonce, ...options.claims }),
      expires_in: 3600,
      scope: options.scope ?? 'openid chatgpt.tokens.use.direct',
    })
  }) as typeof fetch
  return { send, asked, setNonce: (value: string) => (nonce = value) }
}

async function signIn(fake = openai()) {
  auth = chatGptAuth({ store, send: fake.send, port: 0 })
  const page = new URL(await auth.start())
  fake.setNonce(page.searchParams.get('nonce') ?? '')
  const back = `${page.searchParams.get('redirect_uri')}?code=c&client_id=oaiapp_1&state=${page.searchParams.get('state')}`
  return { auth, page, back, fake }
}

describe('Sign in with ChatGPT', () => {
  it('asks to register OpenView and stores the tokens for the owner only', async () => {
    const { auth, page, back, fake } = await signIn()
    expect(page.searchParams.get('client_id')).toBe('dynamic_agent_client')
    expect(page.searchParams.get('agent_name_hint')).toBe('OpenView')
    expect(page.searchParams.get('code_challenge_method')).toBe('S256')
    expect(page.searchParams.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/)

    const landed = await fetch(back)
    expect(await landed.text()).toContain('Signed in')
    expect(auth.account()).toMatchObject({ email: 'a@b.c', clientId: 'oaiapp_1', accessToken: 'access-1' })
    expect(fake.asked[0]?.body.get('code_verifier')).toBeTruthy()
    const { mode } = await stat(join(home, 'assistant.json'))
    if (process.platform !== 'win32') expect(mode & 0o777).toBe(0o600)

    const again = new URL(await auth.start())
    expect(again.searchParams.get('client_id')).toBe('oaiapp_1')
    expect(again.searchParams.has('agent_name_hint')).toBe(false)
    expect(again.searchParams.get('ext_agent_host_id')).toBe(page.searchParams.get('ext_agent_host_id'))
  })

  it.each([
    ['another nonce', { claims: { nonce: 'other' } }],
    ['another audience', { claims: { aud: 'someone-else' } }],
    ['an expired token', { claims: { exp: 1 } }],
    ['no permission to use the plan', { scope: 'openid' }],
  ])('refuses %s', async (_name, options) => {
    const { auth, back } = await signIn(openai(options))
    await expect(auth.finish(back)).rejects.toThrow()
    expect(auth.account()).toBeUndefined()
    expect(auth.problem()).toBeTruthy()
  })

  it('ignores an address from another attempt and keeps waiting', async () => {
    const { auth, back } = await signIn()
    await expect(auth.finish(`${back}x`)).rejects.toThrow('another sign-in')
    expect(auth.pending()).toBe(true)
    await auth.finish(back)
    expect(auth.account()?.subject).toBe('u1')
    expect(auth.pending()).toBe(false)
  })

  it('refreshes once when two requests need a token together', async () => {
    const { auth, back, fake } = await signIn()
    await auth.finish(back)
    store.update((data) => ({ ...data, chatgpt: data.chatgpt && { ...data.chatgpt, expiresAt: 0 } }))
    expect(await Promise.all([auth.accessToken(), auth.accessToken()])).toEqual(['access-2', 'access-2'])
    expect(fake.asked.filter((call) => call.body.get('grant_type') === 'refresh_token')).toHaveLength(1)
    expect(auth.account()?.refreshToken).toBe('refresh-2')
  })

  it('forgets a sign-in OpenAI has ended, and revokes one on sign out', async () => {
    const ended = await signIn(openai({ refreshError: 'invalid_grant' }))
    await ended.auth.finish(ended.back)
    store.update((data) => ({ ...data, chatgpt: data.chatgpt && { ...data.chatgpt, expiresAt: 0 } }))
    await expect(ended.auth.accessToken()).rejects.toThrow('Sign in again')
    expect(ended.auth.account()).toBeUndefined()

    const { auth, back, fake } = await signIn()
    await auth.finish(back)
    await auth.signOut()
    expect(auth.account()).toBeUndefined()
    expect(fake.asked.at(-1)?.body.get('token')).toBeTruthy()
  })

  it('lets nothing cancelled come back', async () => {
    const fake = openai()
    let release = () => {}
    const held = new Promise<void>((resolve) => (release = resolve))
    const slow = (async (input: string, init?: RequestInit) => {
      if (String(init?.body).includes('authorization_code')) await held
      return fake.send(input, init)
    }) as typeof fetch
    const { auth, back } = await signIn({ ...fake, send: slow })
    const finishing = auth.finish(back)
    await auth.signOut()
    release()
    await expect(finishing).rejects.toThrow('cancelled')
    expect(auth.account()).toBeUndefined()
    expect(store.read().chatgptClientId).toBeUndefined()
  })

  it('registers anew for another account, and keeps a chat to the account it began on', async () => {
    const { auth, back } = await signIn()
    await auth.finish(back)
    await expect(auth.accessToken('oaiapp_1:someone-else')).rejects.toThrow('account changed')
    expect(await auth.accessToken('oaiapp_1:u1')).toBe('access-1')
    const other = new URL(await auth.start(true))
    expect(other.searchParams.get('client_id')).toBe('dynamic_agent_client')
  })

  it('survives a request it cannot parse, and two starts at once', async () => {
    const { auth, page } = await signIn()
    const port = Number(new URL(page.searchParams.get('redirect_uri') ?? '').port)
    const status = await new Promise<number | undefined>((resolve, reject) => {
      get({ host: '127.0.0.1', port, path: '//[' }, (response) => resolve(response.statusCode)).on('error', reject)
    })
    expect(status).toBe(400)
    const [first, second] = await Promise.all([auth.start(), auth.start()])
    auth.close()
    for (const url of [first, second]) {
      await expect(fetch(new URL(url).searchParams.get('redirect_uri') ?? '')).rejects.toThrow()
    }
  })

  it('does not lend the Claude login to the network unless it was configured', async () => {
    const make = (env: NodeJS.ProcessEnv, mcpUrl = 'http://127.0.0.1:1/mcp') =>
      createAccounts({ auth: chatGptAuth({ store }), store, mcpUrl, env, fallback: { reason: 'none' } })
    await expect(make({}).use('claude-code', undefined, false)).rejects.toThrow('from the computer')
    await expect(make({}, '').use('claude-code')).rejects.toThrow('HOST')
    await make({ AGENT_PROVIDER: 'claude-code' }).use('claude-code', undefined, false)
    await make({}).use('claude-code')
    expect(store.read().provider).toBe('claude-code')
  })

  it('keeps a configured model working when the settings file is damaged', async () => {
    await writeFile(join(home, 'assistant.json'), '{')
    const fallback = { runner: { name: 'claude-code' as const, model: 'x', run: async () => {} } }
    const accounts = createAccounts({ auth: chatGptAuth({ store }), store, mcpUrl: '', fallback })
    expect(await accounts.setup()).toBe(fallback)
    expect(() => store.read()).toThrow(/^The assistant settings file cannot be read.$/)
  })

  it('answers the panel once signed in, unless the environment set a model up', async () => {
    const { auth, back, fake } = await signIn()
    const options = { auth, store, mcpUrl: 'http://127.0.0.1:1/mcp', send: fake.send, claudeCommand: 'no-such-claude' }
    const accounts = createAccounts({ ...options, fallback: { reason: 'none' } })
    expect((await accounts.overview()).active).toBeNull()
    await accounts.finishChatGpt(back)
    expect(await accounts.overview()).toMatchObject({
      active: 'chatgpt',
      claude: { installed: false },
      chatgpt: { email: 'a@b.c', model: 'm1', models: [{ id: 'm1', name: 'One' }] },
    })
    await expect(accounts.use('chatgpt', 'hidden')).rejects.toThrow('Unknown model')
    await accounts.use('claude-code')
    expect((await accounts.overview()).active).toBe('claude-code')
    await accounts.signOutChatGpt()
    expect((await accounts.overview()).chatgpt.email).toBeNull()
  })
})

describe('ChatGPT requests', () => {
  const events = (list: object[]) =>
    new Response(list.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''))

  it('sends the whole exchange each time, with tools in a namespace', async () => {
    const bodies: Record<string, unknown>[] = []
    const call = { type: 'function_call', call_id: 'c1', name: 'draw', namespace: 'openview', arguments: '{"a":1}' }
    const send = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
      return events([{ type: 'response.output_text.delta', delta: 'ok' }, { type: 'response.output_item.done', item: call }, { type: 'response.completed' }])
    }) as unknown as typeof fetch
    const fakeAuth = { account: () => undefined, accessToken: async () => 'token' } as unknown as ChatGptAuth
    const talk = chatGptProvider(fakeAuth, 'm1', send).start('sys', [{ role: 'user', text: 'hi' }], [{ name: 'draw', description: 'd', inputSchema: {} }])
    let text = ''
    const turn = await talk.next((delta) => (text += delta), new AbortController().signal)
    expect(text).toBe('ok')
    expect(turn.calls).toEqual([{ id: 'c1', name: 'draw', args: { a: 1 }, textAt: 2 }])
    talk.addResults([{ id: 'c1', text: 'done', isError: false }])
    await talk.next(() => {}, new AbortController().signal)
    expect(bodies[0]).toMatchObject({ store: false, stream: true, instructions: 'sys', tools: [{ type: 'namespace', name: 'openview' }] })
    expect(bodies[1]?.input).toEqual([{ role: 'user', content: 'hi' }, call, { type: 'function_call_output', call_id: 'c1', output: 'done' }])
  })

  it('explains a usage limit and runs no calls from a broken stream', async () => {
    const fakeAuth = { account: () => undefined, accessToken: async () => 'token' } as unknown as ChatGptAuth
    const run = (response: Response) =>
      chatGptProvider(fakeAuth, 'm1', (async () => response) as unknown as typeof fetch)
        .start('', [], [])
        .next(() => {}, new AbortController().signal)
    const limit = { type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } } }
    await expect(run(events([limit]))).rejects.toThrow('usage limit')
    const item = { type: 'function_call', call_id: 'c', name: 'draw', arguments: '{}' }
    expect(await run(events([{ type: 'response.output_item.done', item }]))).toMatchObject({ calls: [] })
  })
})
