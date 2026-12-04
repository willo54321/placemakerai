import { describe, expect, it } from 'vitest'
import { handleMcp, parseError, toolError, toolResult, type McpHost } from './protocol'

const MODERN = '2026-07-28'
const VERSION_KEY = 'io.modelcontextprotocol/protocolVersion'
const CAPABILITIES_KEY = 'io.modelcontextprotocol/clientCapabilities'

function host(calls: Array<{ name: string; args: Record<string, unknown> }> = []): McpHost {
  return {
    serverInfo: { name: 'placemaker', title: 'Placemaker', version: '1.0.0' },
    instructions: 'How to use it',
    tools: [
      {
        name: 'echo',
        title: 'Echo',
        description: 'Says it back',
        inputSchema: { type: 'object', properties: { text: { type: 'string' } }, additionalProperties: false },
        annotations: { readOnlyHint: true },
      },
    ],
    async callTool(name, args) {
      calls.push({ name, args })
      return toolResult({ said: args.text ?? null })
    },
  }
}

function headers(values: Record<string, string> = {}) {
  return { get: (name: string) => values[name.toLowerCase()] ?? null }
}

function request(method: string, params?: Record<string, unknown>, id: number | string = 1) {
  return { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) }
}

function modern(method: string, params: Record<string, unknown> = {}, version = MODERN) {
  return request(method, { ...params, _meta: { [VERSION_KEY]: version, [CAPABILITIES_KEY]: {} } })
}

type Answer = { result?: Record<string, any>; error?: { code: number; message: string; data?: any }; id?: unknown }

async function ask(body: unknown, head: Record<string, string> = {}, calls?: Array<{ name: string; args: Record<string, unknown> }>) {
  const answer = await handleMcp(body, headers(head), host(calls))
  return { status: answer.status, body: answer.body as Answer }
}

describe('the handshake Claude’s apps open with', () => {
  it('agrees the client’s version when it is a supported one', async () => {
    const { status, body } = await ask(request('initialize', { protocolVersion: '2025-06-18', capabilities: {} }))
    expect(status).toBe(200)
    expect(body.result).toMatchObject({
      protocolVersion: '2025-06-18',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'placemaker' },
      instructions: 'How to use it',
    })
  })

  it('offers its newest handshake version to a client asking for one it does not have', async () => {
    for (const asked of ['1999-01-01', MODERN, undefined]) {
      const { body } = await ask(request('initialize', { protocolVersion: asked }))
      expect(body.result?.protocolVersion, String(asked)).toBe('2025-11-25')
    }
  })

  it('acknowledges notifications without answering them', async () => {
    const answer = await handleMcp({ jsonrpc: '2.0', method: 'notifications/initialized' }, headers(), host())
    expect(answer).toEqual({ status: 202 })
  })

  it('lists and calls tools', async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = []
    const list = await ask(request('tools/list'), { 'mcp-protocol-version': '2025-06-18' })
    expect(list.body.result?.tools).toHaveLength(1)
    expect(list.body.result).not.toHaveProperty('resultType')

    const call = await ask(request('tools/call', { name: 'echo', arguments: { text: 'hi' } }, 'a'), {}, calls)
    expect(call.status).toBe(200)
    expect(call.body.id).toBe('a')
    expect(JSON.parse(call.body.result?.content[0].text)).toEqual({ said: 'hi' })
    expect(calls).toEqual([{ name: 'echo', args: { text: 'hi' } }])
  })

  it('answers ping', async () => {
    expect((await ask(request('ping'))).body.result).toEqual({})
  })

  it('never runs a tool it does not have, or one given arguments that are not an object', async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = []
    const unknown = await ask(request('tools/call', { name: 'delete_project', arguments: {} }), {}, calls)
    expect(unknown.status).toBe(200)
    expect(unknown.body.error?.code).toBe(-32602)
    const bad = await ask(request('tools/call', { name: 'echo', arguments: ['hi'] }), {}, calls)
    expect(bad.body.error?.code).toBe(-32602)
    expect(calls).toEqual([])
  })

  it('refuses methods it does not have and versions it does not speak', async () => {
    const method = await ask(request('resources/list'))
    expect(method.status).toBe(200)
    expect(method.body.error?.code).toBe(-32601)

    const version = await ask(request('tools/list'), { 'mcp-protocol-version': '2020-01-01' })
    expect(version.status).toBe(400)
    expect(version.body.error?.code).toBe(-32600)
  })

  it('answers each request in a batch and nothing for its notifications', async () => {
    const { status, body } = await ask([
      request('ping', undefined, 1),
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      request('tools/list', undefined, 2),
    ])
    expect(status).toBe(200)
    expect((body as unknown as Answer[]).map(answer => answer.id)).toEqual([1, 2])

    const silent = await handleMcp([{ jsonrpc: '2.0', method: 'notifications/initialized' }], headers(), host())
    expect(silent).toEqual({ status: 202 })
  })

  it('refuses an empty or oversized batch', async () => {
    expect((await ask([])).status).toBe(400)
    const many = Array.from({ length: 11 }, (_, index) => request('ping', undefined, index))
    expect((await ask(many)).status).toBe(400)
  })

  it('refuses what is not a JSON-RPC message', async () => {
    for (const body of [null, 'tools/list', 42, { method: 'tools/list', id: 1 }, { jsonrpc: '2.0', id: 1 }]) {
      const { status, body: answer } = await ask(body)
      expect(status, JSON.stringify(body)).toBe(400)
      expect(answer.error?.code).toBe(-32600)
    }
    expect(parseError()).toMatchObject({ status: 400, body: { error: { code: -32700 } } })
  })
})

describe('the protocol without a handshake', () => {
  it('describes itself', async () => {
    const { status, body } = await ask(modern('server/discover'))
    expect(status).toBe(200)
    expect(body.result).toMatchObject({
      resultType: 'complete',
      capabilities: { tools: {} },
      instructions: 'How to use it',
      _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'placemaker' } },
    })
    expect(body.result?.supportedVersions).toContain(MODERN)
    expect(body.result?.supportedVersions).toContain('2025-06-18')
  })

  it('lists and calls tools', async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = []
    const list = await ask(modern('tools/list'), { 'mcp-protocol-version': MODERN, 'mcp-method': 'tools/list' })
    expect(list.body.result).toMatchObject({ resultType: 'complete', cacheScope: 'public' })
    expect(list.body.result?.tools[0].name).toBe('echo')

    const call = await ask(
      modern('tools/call', { name: 'echo', arguments: { text: 'hi' } }),
      { 'mcp-protocol-version': MODERN, 'mcp-method': 'tools/call', 'mcp-name': 'echo' },
      calls
    )
    expect(call.status).toBe(200)
    expect(call.body.result?.resultType).toBe('complete')
    expect(JSON.parse(call.body.result?.content[0].text)).toEqual({ said: 'hi' })
    // The protocol's own bookkeeping never reaches the tool.
    expect(calls).toEqual([{ name: 'echo', args: { text: 'hi' } }])
  })

  it('reads an encoded tool name header', async () => {
    const encoded = `=?base64?${Buffer.from('echo').toString('base64')}?=`
    const { status } = await ask(modern('tools/call', { name: 'echo' }), { 'mcp-name': encoded })
    expect(status).toBe(200)
  })

  it('says which versions it speaks when asked for another', async () => {
    const { status, body } = await ask(modern('tools/list', {}, '2027-01-01'))
    expect(status).toBe(400)
    expect(body.error?.code).toBe(-32022)
    expect(body.error?.data.requested).toBe('2027-01-01')
    expect(body.error?.data.supported).toContain(MODERN)
  })

  it('asks for the keys every request must carry', async () => {
    const noCapabilities = await ask(request('tools/list', { _meta: { [VERSION_KEY]: MODERN } }))
    expect(noCapabilities.status).toBe(400)
    expect(noCapabilities.body.error?.code).toBe(-32602)

    // A modern header with nothing in the body is a modern request put together wrongly.
    const noMeta = await ask(request('tools/list'), { 'mcp-protocol-version': MODERN })
    expect(noMeta.status).toBe(400)
    expect(noMeta.body.error?.code).toBe(-32602)
  })

  it('refuses headers that disagree with the body', async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = []
    const cases: Array<Record<string, string>> = [
      { 'mcp-protocol-version': '2025-06-18' },
      { 'mcp-method': 'tools/list' },
      { 'mcp-name': 'something_else' },
    ]
    for (const head of cases) {
      const { status, body } = await ask(modern('tools/call', { name: 'echo' }), head, calls)
      expect(status, JSON.stringify(head)).toBe(400)
      expect(body.error?.code).toBe(-32020)
    }
    expect(calls).toEqual([])
  })

  it('has no handshake, and no tools beyond its own', async () => {
    const calls: Array<{ name: string; args: Record<string, unknown> }> = []
    for (const method of ['initialize', 'ping', 'resources/list']) {
      const { status, body } = await ask(modern(method))
      expect(status, method).toBe(404)
      expect(body.error?.code).toBe(-32601)
    }
    const unknown = await ask(modern('tools/call', { name: 'delete_project' }), {}, calls)
    expect(unknown.status).toBe(400)
    expect(unknown.body.error?.code).toBe(-32602)
    expect(calls).toEqual([])
  })

  it('acknowledges notifications', async () => {
    const body = { jsonrpc: '2.0', method: 'notifications/cancelled', params: { _meta: { [VERSION_KEY]: MODERN } } }
    expect(await handleMcp(body, headers(), host())).toEqual({ status: 202 })
  })
})

describe('tool answers', () => {
  it('are JSON text, or the words themselves', () => {
    expect(toolResult({ a: 1 })).toEqual({ content: [{ type: 'text', text: '{\n  "a": 1\n}' }] })
    expect(toolResult('done')).toEqual({ content: [{ type: 'text', text: 'done' }] })
    expect(toolError('No')).toEqual({ content: [{ type: 'text', text: 'No' }], isError: true })
  })
})
