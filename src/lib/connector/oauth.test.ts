import crypto from 'crypto'
import { describe, expect, it } from 'vitest'
import {
  OAuthError,
  STATIC_CLIENT_ID,
  authorizationServerMetadata,
  bearerToken,
  checkAuthorizeRequest,
  clientAllowsRedirect,
  hashToken,
  isAllowedRedirectUri,
  mintConsentTicket,
  newToken,
  protectedResourceMetadata,
  readClient,
  readConsentTicket,
  registerClient,
  resourceMatches,
  verifyPkce,
  wwwAuthenticate,
} from './oauth'

const BASE = 'https://platform.placemakerai.io'
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback'

// Set as the file loads: a describe block below registers a client while the
// tests are still being collected, which is before any beforeAll runs.
process.env.NEXTAUTH_SECRET = 'test-secret'

function pkce() {
  const verifier = crypto.randomBytes(32).toString('base64url')
  return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') }
}

describe('redirect addresses', () => {
  it('accepts only Claude’s callback in production', () => {
    expect(isAllowedRedirectUri(CLAUDE, true)).toBe(true)
    expect(isAllowedRedirectUri('https://claude.com/api/mcp/auth_callback', true)).toBe(true)
    expect(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback/', true)).toBe(false)
    expect(isAllowedRedirectUri('https://claude.ai.evil.example/api/mcp/auth_callback', true)).toBe(false)
    expect(isAllowedRedirectUri('https://evil.example/cb', true)).toBe(false)
    expect(isAllowedRedirectUri('http://localhost:5555/callback', true)).toBe(false)
  })

  it('accepts loopback addresses outside production only', () => {
    expect(isAllowedRedirectUri('http://localhost:5555/callback', false)).toBe(true)
    expect(isAllowedRedirectUri('http://127.0.0.1:6274/oauth/callback', false)).toBe(true)
    expect(isAllowedRedirectUri('https://localhost:5555/callback', false)).toBe(false)
    expect(isAllowedRedirectUri('http://localhost.evil.example/callback', false)).toBe(false)
    expect(isAllowedRedirectUri('http://user@localhost:5555/callback', false)).toBe(false)
    expect(isAllowedRedirectUri('not a url', false)).toBe(false)
  })
})

describe('client registration', () => {
  it('round-trips a registration through the client id', () => {
    const { clientId } = registerClient({ redirect_uris: [CLAUDE], client_name: ' Claude ' }, true)
    expect(readClient(clientId)).toEqual({ id: clientId, name: 'Claude', redirectUris: [CLAUDE] })
  })

  it('refuses a redirect address that is not Claude’s', () => {
    expect(() => registerClient({ redirect_uris: ['https://evil.example/cb'] }, true)).toThrow(OAuthError)
    expect(() => registerClient({ redirect_uris: [CLAUDE, 'https://evil.example/cb'] }, true)).toThrow(OAuthError)
    expect(() => registerClient({ redirect_uris: [] }, true)).toThrow(OAuthError)
    expect(() => registerClient({}, true)).toThrow(OAuthError)
    expect(() => registerClient(null, true)).toThrow(OAuthError)
  })

  it('rejects a client id that has been altered', () => {
    const { clientId } = registerClient({ redirect_uris: [CLAUDE] }, true)
    const [payload, signature] = clientId.slice('pmc_dc_'.length).split('.')
    const forged = Buffer.from(JSON.stringify({ r: ['https://evil.example/cb'], n: null, t: 1 })).toString('base64url')
    expect(readClient(`pmc_dc_${forged}.${signature}`)).toBeNull()
    expect(readClient(`pmc_dc_${payload}.${signature.slice(0, -2)}xx`)).toBeNull()
    expect(readClient('pmc_dc_garbage')).toBeNull()
    expect(readClient('someone-else')).toBeNull()
  })

  it('does not accept a consent ticket as a client id', () => {
    const ticket = mintConsentTicket({ userId: 'u', clientId: 'c', redirectUri: CLAUDE, state: null, codeChallenge: 'x' })
    expect(readClient(`pmc_dc_${ticket}`)).toBeNull()
  })

  it('holds a client to the addresses it registered', () => {
    const { clientId } = registerClient({ redirect_uris: ['http://localhost:1111/callback'] }, false)
    const client = readClient(clientId)!
    // The port is the client's to choose each run; the path is not.
    expect(clientAllowsRedirect(client, 'http://localhost:2222/callback', false)).toBe(true)
    expect(clientAllowsRedirect(client, 'http://localhost:2222/other', false)).toBe(false)
    expect(clientAllowsRedirect(client, CLAUDE, false)).toBe(false)
    // Registered while testing locally, then presented to production.
    expect(clientAllowsRedirect(client, 'http://localhost:2222/callback', true)).toBe(false)
  })

  it('lets the static client use any allowed address, and no other', () => {
    const client = readClient(STATIC_CLIENT_ID)!
    expect(clientAllowsRedirect(client, CLAUDE, true)).toBe(true)
    expect(clientAllowsRedirect(client, 'https://evil.example/cb', true)).toBe(false)
  })
})

describe('authorization request', () => {
  const { challenge } = pkce()
  const { clientId } = registerClient({ redirect_uris: [CLAUDE] }, true)
  const good = {
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CLAUDE,
    state: 'abc',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: `${BASE}/api/mcp`,
  }

  it('accepts a complete request', () => {
    const result = checkAuthorizeRequest(good, BASE, true)
    expect(result.kind).toBe('ok')
  })

  it('never redirects when the client or the address is wrong', () => {
    expect(checkAuthorizeRequest({ ...good, client_id: 'nope' }, BASE, true).kind).toBe('refuse')
    expect(checkAuthorizeRequest({ ...good, redirect_uri: 'https://evil.example/cb' }, BASE, true).kind).toBe('refuse')
    expect(checkAuthorizeRequest({ ...good, redirect_uri: undefined }, BASE, true).kind).toBe('refuse')
  })

  it('sends other mistakes back to the client with state and iss', () => {
    const result = checkAuthorizeRequest({ ...good, code_challenge_method: 'plain' }, BASE, true)
    expect(result.kind).toBe('reject')
    if (result.kind !== 'reject') return
    const url = new URL(result.redirectTo)
    expect(url.origin + url.pathname).toBe(CLAUDE)
    expect(url.searchParams.get('error')).toBe('invalid_request')
    expect(url.searchParams.get('state')).toBe('abc')
    expect(url.searchParams.get('iss')).toBe(BASE)

    expect(checkAuthorizeRequest({ ...good, code_challenge: undefined }, BASE, true).kind).toBe('reject')
    expect(checkAuthorizeRequest({ ...good, response_type: 'token' }, BASE, true).kind).toBe('reject')
    expect(checkAuthorizeRequest({ ...good, resource: 'https://other.example/api/mcp' }, BASE, true).kind).toBe('reject')
  })

  it('compares the resource by origin', () => {
    expect(resourceMatches(undefined, BASE)).toBe(true)
    expect(resourceMatches(`${BASE}/api/mcp`, BASE)).toBe(true)
    expect(resourceMatches(`${BASE}/`, BASE)).toBe(true)
    expect(resourceMatches('https://placemakerai.io/api/mcp', BASE)).toBe(false)
    expect(resourceMatches('nonsense', BASE)).toBe(false)
  })
})

describe('PKCE', () => {
  it('matches a verifier to its challenge', () => {
    const { verifier, challenge } = pkce()
    expect(verifyPkce(verifier, challenge)).toBe(true)
    expect(verifyPkce(pkce().verifier, challenge)).toBe(false)
    expect(verifyPkce('short', challenge)).toBe(false)
    expect(verifyPkce(`${verifier} `, challenge)).toBe(false)
  })
})

describe('consent ticket', () => {
  const ticket = { userId: 'user-1', clientId: 'client', redirectUri: CLAUDE, state: 's', codeChallenge: 'c' }

  it('round-trips until it expires', () => {
    const now = Date.now()
    const signed = mintConsentTicket(ticket, now)
    expect(readConsentTicket(signed, now)).toMatchObject(ticket)
    expect(readConsentTicket(signed, now + 11 * 60 * 1000)).toBeNull()
  })

  it('rejects a ticket that has been altered', () => {
    const signed = mintConsentTicket(ticket)
    const signature = signed.slice(signed.lastIndexOf('.') + 1)
    const forged = Buffer.from(JSON.stringify({ ...ticket, userId: 'user-2', exp: 9999999999 })).toString('base64url')
    expect(readConsentTicket(`${forged}.${signature}`)).toBeNull()
    expect(readConsentTicket('nonsense')).toBeNull()
  })

  it('is tied to the server secret', () => {
    const signed = mintConsentTicket(ticket)
    process.env.NEXTAUTH_SECRET = 'another-secret'
    expect(readConsentTicket(signed)).toBeNull()
    process.env.NEXTAUTH_SECRET = 'test-secret'
    expect(readConsentTicket(signed)).not.toBeNull()
  })
})

describe('tokens and discovery', () => {
  it('makes unguessable tokens and stores only a hash', () => {
    const token = newToken('pmc_at_')
    expect(token).toMatch(/^pmc_at_[A-Za-z0-9_-]{43}$/)
    expect(newToken('pmc_at_')).not.toBe(token)
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashToken(token)).not.toContain(token.slice(7))
  })

  it('reads a bearer header', () => {
    expect(bearerToken('Bearer abc')).toBe('abc')
    expect(bearerToken('bearer abc')).toBe('abc')
    expect(bearerToken('Basic abc')).toBeNull()
    expect(bearerToken(null)).toBeNull()
  })

  it('describes the server where Claude looks for it', () => {
    expect(protectedResourceMetadata(BASE)).toMatchObject({
      resource: `${BASE}/api/mcp`,
      authorization_servers: [BASE],
    })
    const metadata = authorizationServerMetadata(BASE)
    expect(metadata.issuer).toBe(BASE)
    expect(metadata.code_challenge_methods_supported).toEqual(['S256'])
    expect(metadata).not.toHaveProperty('client_id_metadata_document_supported')
    expect(wwwAuthenticate(BASE, false)).toBe(
      `Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource/api/mcp"`
    )
    expect(wwwAuthenticate(BASE, true)).toContain('error="invalid_token"')
  })
})
