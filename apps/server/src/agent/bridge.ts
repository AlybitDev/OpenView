import { randomUUID } from 'node:crypto'
import type { AgentCommand, AgentReply, AgentRequest } from '@openview/shared'

export interface ChartClient {
  id: string
  /** A tab loaded before an upgrade; it would misread newer commands. */
  outdated?: boolean
  /** On another machine, so it never takes unpinned work from a local tab. */
  remote?: boolean
  send(request: AgentRequest): void
}

const TIMEOUT_MS = 10_000
/** A trade may first wait for a market's live price; it must not outlive the call. */
const SLOW_TIMEOUT_MS = 2 * TIMEOUT_MS

/** Relays commands to the open chart the user touched last, and awaits its answer. */
export class AgentBridge {
  private clients: ChartClient[] = []
  /** The tab the user touched last; kept across its reconnects. */
  private focused: string | undefined
  private readonly pending = new Map<string, { client: ChartClient; settle: (reply: AgentReply) => void }>()
  private readonly timeoutMs: number

  constructor(timeoutMs = TIMEOUT_MS) {
    this.timeoutMs = timeoutMs
  }

  /** Returns the disconnect function. */
  connect(client: ChartClient): () => void {
    this.clients.push(client)
    return () => {
      this.clients = this.clients.filter((other) => other !== client)
      for (const [id, waiting] of this.pending) {
        if (waiting.client === client) waiting.settle({ id, ok: false, error: 'The chart tab was closed.' })
      }
    }
  }

  /** Only the user's focus moves commands; a background reconnect cannot. */
  focus(clientId: string): void {
    this.focused = clientId
  }

  reply(reply: AgentReply): void {
    this.pending.get(reply.id)?.settle(reply)
  }

  /** `clientId` pins the command to one tab; otherwise the focused one gets it. */
  call(command: AgentCommand, clientId?: string): Promise<unknown> {
    // An empty id is still an id: only an omitted one falls back to focus.
    const local = this.clients.filter((other) => !other.remote)
    const unpinned = local.length > 0 ? local : this.clients
    const client = clientId !== undefined
      ? this.clients.find((other) => other.id === clientId)
      : (unpinned.find((other) => other.id === this.focused) ?? unpinned[0])
    if (!client) {
      return Promise.reject(new Error('No chart is open. Open OpenView in a browser and try again.'))
    }
    if (client.outdated && command.type === 'workspace') {
      return Promise.reject(new Error('Reload the OpenView tab: it is running an older version.'))
    }
    const id = randomUUID()
    // These wait on market data before they can answer.
    const slow = command.type === 'workspace' && /^(paper_|scan_|backtest)/.test(command.action)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => settle({ id, ok: false, error: 'The chart did not answer in time.' }),
        slow ? Math.max(this.timeoutMs, SLOW_TIMEOUT_MS) : this.timeoutMs,
      )
      const settle = (reply: AgentReply): void => {
        clearTimeout(timer)
        this.pending.delete(id)
        if (reply.ok) resolve(reply.result)
        else reject(new Error(reply.error))
      }
      this.pending.set(id, { client, settle })
      client.send({ id, command })
    })
  }
}
