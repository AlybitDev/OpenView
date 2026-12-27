/**
 * The tools-only slice of MCP over Streamable HTTP, stateless, using the
 * `initialize` handshake. Newer clients are told the version is unsupported and
 * fall back to it.
 */
import { TOOLS, type ToolContext } from './tools.ts'

export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26']

interface RpcResponse {
  jsonrpc: '2.0'
  id: string | number | null
  result?: unknown
  error?: { code: number; message: string }
}

const failure = (id: RpcResponse['id'], code: number, message: string): RpcResponse => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
})

/** Handles one message; `null` means it was a notification and gets no body. */
export async function handleMcp(message: unknown, context: ToolContext): Promise<RpcResponse | null> {
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    return failure(null, -32600, 'Invalid request')
  }
  const { id, method, params } = message as { id?: unknown; method?: unknown; params?: Record<string, unknown> }
  if (typeof id !== 'string' && typeof id !== 'number') return null
  const ok = (result: unknown): RpcResponse => ({ jsonrpc: '2.0', id, result })

  if (method === 'initialize') {
    const asked = params?.protocolVersion
    return ok({
      protocolVersion: PROTOCOL_VERSIONS.find((v) => v === asked) ?? PROTOCOL_VERSIONS[0],
      capabilities: { tools: {} },
      serverInfo: { name: 'openview', version: '0.1.0' },
      instructions:
        'Read and annotate the chart the user has open. Read candles before drawing, pass the symbol you analysed, and say what you drew and why. Levels are observations, not financial advice.',
    })
  }
  if (method === 'ping') return ok({})
  if (method === 'tools/list') {
    return ok({ tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) })
  }
  if (method === 'tools/call') {
    const tool = TOOLS.find((candidate) => candidate.name === params?.name)
    if (!tool) return failure(id, -32602, 'Unknown tool')
    const args = params?.arguments === undefined ? {} : params.arguments
    try {
      // A misspelled or mistyped argument must not silently widen what a tool does.
      if (typeof args !== 'object' || args === null || Array.isArray(args)) {
        throw new Error('arguments must be an object')
      }
      const unknown = Object.keys(args).filter((key) => !(key in tool.inputSchema.properties))
      if (unknown.length > 0) throw new Error(`Unknown argument: ${unknown.join(', ')}`)
      const result = await tool.run(args as Record<string, unknown>, context)
      return ok({ content: [{ type: 'text', text: JSON.stringify(result) }] })
    } catch (error) {
      // Tool failures go back to the model so it can correct itself.
      const text = error instanceof Error ? error.message : 'The tool failed'
      return ok({ content: [{ type: 'text', text }], isError: true })
    }
  }
  return failure(id, -32601, 'Method not found')
}
