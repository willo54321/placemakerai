// The MCP wire protocol for the Claude connector, as JSON-RPC over one HTTP
// POST with a JSON answer (no streaming, no sessions, nothing kept between
// requests). Pure — the route supplies the tools — and relative imports only so
// vitest can load it.
//
// Two eras of the protocol are spoken on the same address:
//  - Legacy (2024-11-05 … 2025-11-25): the client opens with `initialize`.
//    Claude's apps do this today.
//  - Modern (2026-07-28): no handshake. Every request names its protocol
//    version in `params._meta`, and that key is how the two are told apart.

export const MODERN_VERSIONS = ['2026-07-28']
export const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
export const SUPPORTED_VERSIONS = MODERN_VERSIONS.concat(LEGACY_VERSIONS)

const META_VERSION = 'io.modelcontextprotocol/protocolVersion'
const META_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities'
const META_SERVER = 'io.modelcontextprotocol/serverInfo'

// JSON-RPC error codes, and the two the modern protocol adds.
const PARSE_ERROR = -32700
const INVALID_REQUEST = -32600
const METHOD_NOT_FOUND = -32601
const INVALID_PARAMS = -32602
const HEADER_MISMATCH = -32020
const UNSUPPORTED_VERSION = -32022

const MAX_BATCH = 10
/** The tool list is the same for every caller and only changes with a deploy. */
const LIST_TTL_MS = 5 * 60 * 1000

export interface ToolDefinition {
  name: string
  title: string
  description: string
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties: false }
  annotations: {
    readOnlyHint?: boolean
    destructiveHint?: boolean
    idempotentHint?: boolean
    openWorldHint?: boolean
  }
}

export interface ToolResult {
  content: Array<{ type: 'text'; text: string }>
  isError?: boolean
}

export interface McpHost {
  serverInfo: { name: string; title: string; version: string }
  instructions: string
  tools: ToolDefinition[]
  /** Only called for a tool that is in `tools`, with an object for its arguments. */
  callTool(name: string, args: Record<string, unknown>): Promise<ToolResult>
}

export interface McpResponse {
  status: number
  /** Absent for a 202: an accepted notification has no answer. */
  body?: unknown
}

type Headers = { get(name: string): string | null }
type Id = string | number | null

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function failure(id: Id, code: number, message: string, data?: unknown) {
  return { jsonrpc: '2.0', id, error: data === undefined ? { code, message } : { code, message, data } }
}

function success(id: Id, result: unknown) {
  return { jsonrpc: '2.0', id, result }
}

export function parseError(): McpResponse {
  return { status: 400, body: failure(null, PARSE_ERROR, 'Parse error') }
}

/** A message with no `id` is a notification: acknowledged, never answered. */
function isNotification(message: Record<string, unknown>): boolean {
  return !('id' in message)
}

function requestId(message: Record<string, unknown>): Id {
  const id = message.id
  return typeof id === 'string' || typeof id === 'number' ? id : null
}

/** `Mcp-Name` may arrive encoded (`=?base64?…?=`) when the name isn't plain ASCII. */
function decodeHeader(value: string): string {
  const match = /^=\?base64\?(.*)\?=$/.exec(value.trim())
  return match ? Buffer.from(match[1], 'base64').toString('utf8') : value.trim()
}

function knownTool(host: McpHost, name: unknown): name is string {
  return typeof name === 'string' && host.tools.some(tool => tool.name === name)
}

// --- Legacy -------------------------------------------------------------------

async function legacyMessage(
  message: unknown,
  headers: Headers,
  host: McpHost
): Promise<{ status: number; body?: unknown }> {
  if (!isObject(message) || message.jsonrpc !== '2.0') {
    return { status: 400, body: failure(null, INVALID_REQUEST, 'Invalid request') }
  }
  if (typeof message.method !== 'string') {
    // An answer to a request from the server. This server never sends one, so
    // there is nothing to match it to; accept and move on.
    if ('result' in message || 'error' in message) return { status: 202 }
    return { status: 400, body: failure(requestId(message), INVALID_REQUEST, 'Invalid request') }
  }
  if (isNotification(message)) return { status: 202 }

  const id = requestId(message)
  const params = isObject(message.params) ? message.params : {}

  if (message.method === 'initialize') {
    const asked = params.protocolVersion
    return {
      status: 200,
      body: success(id, {
        // The client's version when it is one of ours; otherwise our newest
        // legacy one, and the client decides whether it can carry on.
        protocolVersion: typeof asked === 'string' && LEGACY_VERSIONS.indexOf(asked) !== -1 ? asked : LEGACY_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: host.serverInfo,
        instructions: host.instructions,
      }),
    }
  }

  // After the handshake the client repeats the agreed version on each request.
  // Absent means a client older than the header (2025-03-26).
  const version = headers.get('mcp-protocol-version')
  if (version && LEGACY_VERSIONS.indexOf(version) === -1) {
    return { status: 400, body: failure(id, INVALID_REQUEST, `Unsupported protocol version: ${version}`) }
  }

  switch (message.method) {
    case 'ping':
      return { status: 200, body: success(id, {}) }
    case 'tools/list':
      return { status: 200, body: success(id, { tools: host.tools }) }
    case 'tools/call': {
      if (!knownTool(host, params.name)) {
        return { status: 200, body: failure(id, INVALID_PARAMS, `Unknown tool: ${String(params.name)}`) }
      }
      if (params.arguments !== undefined && !isObject(params.arguments)) {
        return { status: 200, body: failure(id, INVALID_PARAMS, 'Tool arguments must be an object') }
      }
      return { status: 200, body: success(id, await host.callTool(params.name, params.arguments ?? {})) }
    }
    default:
      return { status: 200, body: failure(id, METHOD_NOT_FOUND, `Method not found: ${message.method}`) }
  }
}

// --- Modern -------------------------------------------------------------------

async function modernMessage(
  message: Record<string, unknown>,
  headers: Headers,
  host: McpHost
): Promise<McpResponse> {
  if (message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return { status: 400, body: failure(requestId(message), INVALID_REQUEST, 'Invalid request') }
  }
  if (isNotification(message)) return { status: 202 }

  const id = requestId(message)
  const method = message.method
  const params = isObject(message.params) ? message.params : {}
  const meta = isObject(params._meta) ? params._meta : {}
  const bad = (code: number, text: string, data?: unknown): McpResponse => ({
    status: 400,
    body: failure(id, code, text, data),
  })

  const version = meta[META_VERSION]
  if (typeof version !== 'string') return bad(INVALID_PARAMS, `Missing required _meta key: ${META_VERSION}`)
  if (MODERN_VERSIONS.indexOf(version) === -1) {
    return bad(UNSUPPORTED_VERSION, 'Unsupported protocol version', {
      supported: SUPPORTED_VERSIONS,
      requested: version,
    })
  }
  if (!isObject(meta[META_CAPABILITIES])) {
    return bad(INVALID_PARAMS, `Missing required _meta key: ${META_CAPABILITIES}`)
  }

  // The headers repeat what the body says so a proxy can route without reading
  // it. Nothing here routes on them, so one that is missing is let through; one
  // that disagrees with the body means the request was put together wrongly.
  const headerVersion = headers.get('mcp-protocol-version')
  if (headerVersion && headerVersion.trim() !== version) {
    return bad(HEADER_MISMATCH, 'MCP-Protocol-Version header does not match the request')
  }
  const headerMethod = headers.get('mcp-method')
  if (headerMethod && headerMethod.trim() !== method) {
    return bad(HEADER_MISMATCH, 'Mcp-Method header does not match the request')
  }

  const complete = (result: Record<string, unknown>): McpResponse => ({
    status: 200,
    body: success(id, { resultType: 'complete', ...result, _meta: { [META_SERVER]: host.serverInfo } }),
  })

  switch (method) {
    case 'server/discover':
      return complete({
        supportedVersions: SUPPORTED_VERSIONS,
        capabilities: { tools: {} },
        instructions: host.instructions,
        ttlMs: LIST_TTL_MS,
        cacheScope: 'public',
      })
    case 'tools/list':
      return complete({ tools: host.tools, ttlMs: LIST_TTL_MS, cacheScope: 'public' })
    case 'tools/call': {
      const headerName = headers.get('mcp-name')
      if (headerName && decodeHeader(headerName) !== params.name) {
        return bad(HEADER_MISMATCH, 'Mcp-Name header does not match the request')
      }
      if (!knownTool(host, params.name)) return bad(INVALID_PARAMS, `Unknown tool: ${String(params.name)}`)
      if (params.arguments !== undefined && !isObject(params.arguments)) {
        return bad(INVALID_PARAMS, 'Tool arguments must be an object')
      }
      return complete({ ...(await host.callTool(params.name, params.arguments ?? {})) })
    }
    default:
      // Includes `initialize` and `ping`, which this version of the protocol dropped.
      return { status: 404, body: failure(id, METHOD_NOT_FOUND, `Method not found: ${method}`) }
  }
}

// --- Entry ----------------------------------------------------------------------

function isModern(message: unknown, headers: Headers): message is Record<string, unknown> {
  if (!isObject(message)) return false
  const params = message.params
  if (isObject(params) && isObject(params._meta) && META_VERSION in params._meta) return true
  // A modern header with no `_meta` is a modern request missing its required
  // key, and should be told so rather than be answered as a legacy one.
  return MODERN_VERSIONS.indexOf((headers.get('mcp-protocol-version') ?? '').trim()) !== -1
}

/** Answer one POST body: a JSON-RPC message, or a legacy batch of them. */
export async function handleMcp(body: unknown, headers: Headers, host: McpHost): Promise<McpResponse> {
  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_BATCH) {
      return { status: 400, body: failure(null, INVALID_REQUEST, `A batch must hold between 1 and ${MAX_BATCH} messages`) }
    }
    const answers: unknown[] = []
    for (const message of body) {
      const answer = await legacyMessage(message, headers, host)
      if (answer.body !== undefined) answers.push(answer.body)
    }
    return answers.length ? { status: 200, body: answers } : { status: 202 }
  }
  if (isModern(body, headers)) return modernMessage(body, headers, host)
  return legacyMessage(body, headers, host)
}

/** Build a tool's answer. Tools return data; Claude reads it as JSON text. */
export function toolResult(value: unknown): ToolResult {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] }
}

export function toolError(message: string): ToolResult {
  return { content: [{ type: 'text', text: message }], isError: true }
}
