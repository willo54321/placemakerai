import { NextResponse } from 'next/server'
import { connectorBase } from '@/lib/connector/base'
import { exchangeCode, refreshTokens } from '@/lib/connector/grants'
import { OAuthError, resourceMatches } from '@/lib/connector/oauth'
import { rateLimitResponse } from '@/lib/rate-limit'

// Where Claude swaps an approval code for tokens, and later a refresh token
// for a new pair (RFC 6749 §4.1.3 and §6). Claude is a public client: there is
// no client secret, and PKCE is what ties the code to whoever started sign-in.

/** The form fields, from the urlencoded body the spec asks for (or JSON, leniently). */
async function readFields(request: Request): Promise<(name: string) => string | null> {
  const type = request.headers.get('content-type') ?? ''
  if (type.indexOf('application/json') !== -1) {
    const body = await request.json().catch(() => null)
    const fields = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
    return name => (typeof fields[name] === 'string' ? (fields[name] as string) : null)
  }
  const params = new URLSearchParams(await request.text())
  return name => params.get(name)
}

export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, 'oauth-token', 60, 60_000)
  if (limited) return limited

  try {
    const field = await readFields(request)
    if (!resourceMatches(field('resource'), connectorBase(request))) {
      throw new OAuthError('invalid_target', 'resource must be this server')
    }

    const grantType = field('grant_type')
    let tokens
    if (grantType === 'authorization_code') {
      const code = field('code')
      const codeVerifier = field('code_verifier')
      if (!code || !codeVerifier) throw new OAuthError('invalid_request', 'code and code_verifier are required')
      tokens = await exchangeCode({
        code,
        codeVerifier,
        clientId: field('client_id'),
        redirectUri: field('redirect_uri'),
      })
    } else if (grantType === 'refresh_token') {
      const refreshToken = field('refresh_token')
      if (!refreshToken) throw new OAuthError('invalid_request', 'refresh_token is required')
      tokens = await refreshTokens({ refreshToken, clientId: field('client_id') })
    } else {
      throw new OAuthError('unsupported_grant_type', 'grant_type must be authorization_code or refresh_token')
    }
    return NextResponse.json(tokens, { headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' } })
  } catch (err) {
    if (!(err instanceof OAuthError)) throw err
    return NextResponse.json(
      { error: err.code, error_description: err.description },
      { status: err.status, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
