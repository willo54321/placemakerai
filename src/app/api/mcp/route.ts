import { NextResponse, after } from 'next/server'
import type { ToolContext } from '@/lib/connector/actions'
import { ToolError } from '@/lib/connector/args'
import { connectorBase } from '@/lib/connector/base'
import { authenticateAccessToken, type ConnectorCaller } from '@/lib/connector/grants'
import { bearerToken, wwwAuthenticate } from '@/lib/connector/oauth'
import { handleMcp, parseError, type McpResponse } from '@/lib/connector/protocol'
import { connectorHost } from '@/lib/connector/tools'
import { rateLimitResponse } from '@/lib/rate-limit'

// The Claude connector: an MCP server Claude's apps call to set up a new
// project. One JSON answer per POST — no streaming and no sessions — so it
// runs like any other route. Sign-in is OAuth (src/lib/connector/oauth.ts),
// approved by a super admin on /oauth/authorize; what the tools may do is in
// src/lib/connector/actions.ts.

export const runtime = 'nodejs'
// connect_inbox signs in to the mailbox before answering, and its first read
// carries on after the answer has gone.
export const maxDuration = 120

// A site boundary is the only large thing a tool takes.
const MAX_BODY_BYTES = 4 * 1024 * 1024

async function identify(request: Request): Promise<{ presented: boolean; caller: ConnectorCaller | null }> {
  const token = bearerToken(request.headers.get('authorization'))
  return { presented: token !== null, caller: token ? await authenticateAccessToken(token) : null }
}

/** The 401 that makes Claude sign in (or, with a dead token, refresh it). */
function unauthorized(request: Request, presented: boolean) {
  return NextResponse.json(
    { error: 'unauthorized' },
    {
      status: 401,
      headers: { 'WWW-Authenticate': wwwAuthenticate(connectorBase(request), presented), 'Cache-Control': 'no-store' },
    }
  )
}

function respond(answer: McpResponse) {
  if (answer.body === undefined) return new NextResponse(null, { status: answer.status })
  return NextResponse.json(answer.body, { status: answer.status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request) {
  const { presented, caller } = await identify(request)
  if (!caller) return unauthorized(request, presented)

  // Every Claude conversation reaches us from the same few addresses, so the
  // allowance is per connection rather than per address.
  const limited = await rateLimitResponse(request, 'connector', 120, 60_000, caller.grantId)
  if (limited) return limited

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Request too large' }, { status: 413 })
  }
  const raw = await request.text()
  if (raw.length > MAX_BODY_BYTES) return NextResponse.json({ error: 'Request too large' }, { status: 413 })
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return respond(parseError())
  }

  const context: ToolContext = {
    base: connectorBase(request),
    grantId: caller.grantId,
    actor: caller.user,
    async limit(scope, max, windowMs, bucket) {
      if (await rateLimitResponse(request, scope, max, windowMs, bucket)) {
        throw new ToolError('Too many of these in a short time. Wait a little and try again.')
      }
    },
    defer(task) {
      after(() => task().catch(err => console.error('connector: deferred work failed', err)))
    },
  }
  return respond(await handleMcp(body, request.headers, connectorHost(context)))
}

// There is no stream to open and no session to end. A caller without a token
// is still told to sign in, since some clients probe with a GET first.
async function notAllowed(request: Request) {
  const { presented, caller } = await identify(request)
  if (!caller) return unauthorized(request, presented)
  return new NextResponse(null, { status: 405, headers: { Allow: 'POST' } })
}

export { notAllowed as GET, notAllowed as DELETE }
