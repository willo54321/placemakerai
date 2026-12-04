import { NextResponse } from 'next/server'
import { isProduction } from '@/lib/connector/base'
import { OAuthError, SCOPE, registerClient } from '@/lib/connector/oauth'
import { rateLimitResponse } from '@/lib/rate-limit'

// Claude registers itself here each time the connector is added (RFC 7591).
// Nothing is stored and nothing is granted: the client id that comes back is
// just the registration, signed. Access comes from a super admin approving on
// /oauth/authorize.
export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, 'oauth-register', 30, 60_000)
  if (limited) return limited

  const body = await request.json().catch(() => null)
  try {
    const client = registerClient(body, isProduction())
    return NextResponse.json(
      {
        client_id: client.clientId,
        client_id_issued_at: client.issuedAt,
        redirect_uris: client.redirectUris,
        ...(client.clientName ? { client_name: client.clientName } : {}),
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        scope: SCOPE,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    if (!(err instanceof OAuthError)) throw err
    return NextResponse.json({ error: err.code, error_description: err.description }, { status: err.status })
  }
}
