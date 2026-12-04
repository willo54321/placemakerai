import crypto from 'crypto'

// The sign-in rules for the Claude connector (the MCP server at /api/mcp):
// which clients and redirect addresses are accepted, and how the values handed
// out along the way are signed and checked. Pure — no database, and relative
// imports only so vitest can load it. The stored half is in ./grants.

/** The one permission a connection carries: the onboarding tools, nothing else. */
export const SCOPE = 'onboarding'
export const MCP_PATH = '/api/mcp'

export const ACCESS_TOKEN_TTL_S = 60 * 60
/** Sliding: every refresh pushes it out again, so only an unused connection lapses. */
export const REFRESH_TOKEN_TTL_S = 90 * 24 * 60 * 60
export const CODE_TTL_S = 5 * 60
/**
 * A refresh token may be presented again this soon after it was used — the
 * answer to the first request can be lost on the way back. Later than this it
 * is treated as a copied token and the whole connection is disconnected.
 */
export const REFRESH_REUSE_GRACE_S = 60
export const CONSENT_TICKET_TTL_S = 10 * 60

/** For a client that is given its id by hand rather than registering itself. */
export const STATIC_CLIENT_ID = 'placemaker-connector'
const REGISTERED_CLIENT_PREFIX = 'pmc_dc_'

const MAX_REDIRECT_URIS = 4
const MAX_REDIRECT_URI_LENGTH = 200
const MAX_CLIENT_NAME_LENGTH = 80
const MAX_STATE_LENGTH = 2000

// Where Claude's apps collect the sign-in result. Nothing else may receive a
// code in production: a code sent anywhere else is a code handed to a stranger.
const CLAUDE_REDIRECT_URIS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
]

export class OAuthError extends Error {
  constructor(
    public code: string,
    public description: string,
    public status = 400
  ) {
    super(description)
  }
}

// --- Redirect addresses ---------------------------------------------------

function parseUrl(value: string): URL | null {
  try {
    return new URL(value)
  } catch {
    return null
  }
}

/** A command-line client (Claude Code, the MCP Inspector) listening on this machine. */
function isLoopbackRedirect(uri: string): boolean {
  const url = parseUrl(uri)
  if (!url) return false
  return (
    url.protocol === 'http:' &&
    (url.hostname === 'localhost' || url.hostname === '127.0.0.1') &&
    !url.username &&
    !url.password &&
    !url.hash
  )
}

/**
 * Whether a sign-in result may be sent to `uri` at all. Loopback addresses are
 * for testing against a local server only; production accepts Claude's own
 * callback and nothing else.
 */
export function isAllowedRedirectUri(uri: string, production: boolean): boolean {
  if (CLAUDE_REDIRECT_URIS.indexOf(uri) !== -1) return true
  return !production && isLoopbackRedirect(uri)
}

/** Loopback clients pick a free port each time, so the port is not compared (RFC 8252 §7.3). */
function sameRedirect(registered: string, requested: string): boolean {
  if (registered === requested) return true
  if (!isLoopbackRedirect(registered) || !isLoopbackRedirect(requested)) return false
  const a = new URL(registered)
  const b = new URL(requested)
  return a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search
}

// --- Signed values ----------------------------------------------------------

function signingKey(): Buffer {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set')
  return Buffer.from(crypto.hkdfSync('sha256', secret, 'placemaker', 'connector-oauth', 32))
}

function sign(purpose: string, payload: string): string {
  return crypto.createHmac('sha256', signingKey()).update(`${purpose}:${payload}`).digest('base64url')
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

// `purpose` keeps one kind of signed value from being accepted as another.
function signValue(purpose: string, value: unknown): string {
  const payload = Buffer.from(JSON.stringify(value)).toString('base64url')
  return `${payload}.${sign(purpose, payload)}`
}

function readSigned(purpose: string, signed: string): unknown {
  const dot = signed.lastIndexOf('.')
  if (dot <= 0) return null
  const payload = signed.slice(0, dot)
  if (!safeEqual(sign(purpose, payload), signed.slice(dot + 1))) return null
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

// --- Clients ----------------------------------------------------------------

export interface ConnectorClient {
  id: string
  name: string | null
  /** Null for the static client: any allowed address. */
  redirectUris: string[] | null
}

/**
 * Register a client (RFC 7591). Claude registers itself afresh each time the
 * connector is added, so nothing is stored: the client id *is* the registration,
 * signed so it can't be altered afterwards.
 */
export function registerClient(
  body: unknown,
  production: boolean,
  now = Date.now()
): { clientId: string; redirectUris: string[]; clientName: string | null; issuedAt: number } {
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const uris = input.redirect_uris
  if (!Array.isArray(uris) || uris.length === 0 || uris.length > MAX_REDIRECT_URIS) {
    throw new OAuthError('invalid_redirect_uri', `redirect_uris must list between 1 and ${MAX_REDIRECT_URIS} addresses`)
  }
  const redirectUris: string[] = []
  for (const uri of uris) {
    if (typeof uri !== 'string' || uri.length > MAX_REDIRECT_URI_LENGTH || !isAllowedRedirectUri(uri, production)) {
      throw new OAuthError('invalid_redirect_uri', 'Only Claude can connect: that redirect address is not accepted')
    }
    redirectUris.push(uri)
  }
  const clientName =
    typeof input.client_name === 'string' && input.client_name.trim()
      ? input.client_name.trim().slice(0, MAX_CLIENT_NAME_LENGTH)
      : null
  const issuedAt = Math.floor(now / 1000)
  const clientId = REGISTERED_CLIENT_PREFIX + signValue('dc', { r: redirectUris, n: clientName, t: issuedAt })
  return { clientId, redirectUris, clientName, issuedAt }
}

export function readClient(clientId: string): ConnectorClient | null {
  if (clientId === STATIC_CLIENT_ID) return { id: clientId, name: null, redirectUris: null }
  if (clientId.indexOf(REGISTERED_CLIENT_PREFIX) !== 0) return null
  const record = readSigned('dc', clientId.slice(REGISTERED_CLIENT_PREFIX.length)) as
    | { r?: unknown; n?: unknown }
    | null
  if (!record || !Array.isArray(record.r)) return null
  return {
    id: clientId,
    name: typeof record.n === 'string' ? record.n : null,
    redirectUris: record.r.filter((uri): uri is string => typeof uri === 'string'),
  }
}

/** The address must be one the client registered *and* still be on the allowlist. */
export function clientAllowsRedirect(client: ConnectorClient, redirectUri: string, production: boolean): boolean {
  if (!isAllowedRedirectUri(redirectUri, production)) return false
  if (!client.redirectUris) return true
  return client.redirectUris.some(registered => sameRedirect(registered, redirectUri))
}

// --- The authorization request ----------------------------------------------

export interface AuthorizeQuery {
  response_type?: string
  client_id?: string
  redirect_uri?: string
  state?: string
  code_challenge?: string
  code_challenge_method?: string
  resource?: string
}

export type AuthorizeRequest =
  | { kind: 'ok'; client: ConnectorClient; redirectUri: string; state: string | null; codeChallenge: string }
  /** Told to the person on the page. Never sent to the redirect address, which can't be trusted yet. */
  | { kind: 'refuse'; reason: string }
  /** The client is known, so the error goes back to it. */
  | { kind: 'reject'; redirectTo: string }

export function isCodeChallenge(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value)
}

/** PKCE S256 (RFC 7636): the verifier's SHA-256 must be the challenge sent at the start. */
export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false
  return safeEqual(crypto.createHash('sha256').update(verifier).digest('base64url'), challenge)
}

/**
 * The `resource` a client names (RFC 8707) must be this server. Only the
 * origin is compared: clients differ on trailing slashes and on whether they
 * send the MCP path or the site root, and there is only one resource here.
 */
export function resourceMatches(resource: string | null | undefined, base: string): boolean {
  if (!resource) return true
  const url = parseUrl(resource)
  return Boolean(url) && url!.origin === new URL(base).origin
}

/** The redirect back to the client, with `iss` (RFC 9207) on every answer. */
export function redirectBack(
  redirectUri: string,
  base: string,
  state: string | null,
  params: Record<string, string>
): string {
  const url = new URL(redirectUri)
  Object.keys(params).forEach(key => url.searchParams.set(key, params[key]))
  if (state !== null) url.searchParams.set('state', state)
  url.searchParams.set('iss', base)
  return url.toString()
}

export function checkAuthorizeRequest(query: AuthorizeQuery, base: string, production: boolean): AuthorizeRequest {
  const client = query.client_id ? readClient(query.client_id) : null
  if (!client) return { kind: 'refuse', reason: 'This request did not come from a client Placemaker recognises.' }

  const redirectUri = query.redirect_uri ?? ''
  if (!redirectUri || !clientAllowsRedirect(client, redirectUri, production)) {
    return { kind: 'refuse', reason: 'This request would send the sign-in result somewhere other than Claude.' }
  }
  const state = query.state ?? null
  if (state !== null && state.length > MAX_STATE_LENGTH) {
    return { kind: 'refuse', reason: 'This request is malformed.' }
  }

  const reject = (error: string, description: string): AuthorizeRequest => ({
    kind: 'reject',
    redirectTo: redirectBack(redirectUri, base, state, { error, error_description: description }),
  })
  if (query.response_type !== 'code') {
    return reject('unsupported_response_type', 'response_type must be "code"')
  }
  if (query.code_challenge_method !== 'S256' || !query.code_challenge || !isCodeChallenge(query.code_challenge)) {
    return reject('invalid_request', 'A PKCE code_challenge with code_challenge_method=S256 is required')
  }
  if (!resourceMatches(query.resource, base)) {
    return reject('invalid_target', 'resource must be this server')
  }
  return { kind: 'ok', client, redirectUri, state, codeChallenge: query.code_challenge }
}

// --- The consent ticket -------------------------------------------------------

// What the consent page was shown, signed, so the Approve button can only
// approve exactly that request for exactly that signed-in person.
export interface ConsentTicket {
  userId: string
  clientId: string
  redirectUri: string
  state: string | null
  codeChallenge: string
  exp: number
}

export function mintConsentTicket(ticket: Omit<ConsentTicket, 'exp'>, now = Date.now()): string {
  return signValue('ct', { ...ticket, exp: Math.floor(now / 1000) + CONSENT_TICKET_TTL_S })
}

export function readConsentTicket(signed: string, now = Date.now()): ConsentTicket | null {
  const ticket = readSigned('ct', signed) as Partial<ConsentTicket> | null
  if (
    !ticket ||
    typeof ticket.userId !== 'string' ||
    typeof ticket.clientId !== 'string' ||
    typeof ticket.redirectUri !== 'string' ||
    typeof ticket.codeChallenge !== 'string' ||
    typeof ticket.exp !== 'number' ||
    ticket.exp * 1000 < now
  ) {
    return null
  }
  return {
    userId: ticket.userId,
    clientId: ticket.clientId,
    redirectUri: ticket.redirectUri,
    state: typeof ticket.state === 'string' ? ticket.state : null,
    codeChallenge: ticket.codeChallenge,
    exp: ticket.exp,
  }
}

// --- Tokens -------------------------------------------------------------------

export type TokenPrefix = 'pmc_at_' | 'pmc_rt_' | 'pmc_ac_'

export function newToken(prefix: TokenPrefix): string {
  return prefix + crypto.randomBytes(32).toString('base64url')
}

/** Only the hash is stored: a database dump holds nothing that can be presented. */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function bearerToken(authorization: string | null): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(authorization ?? '')
  return match ? match[1] : null
}

// --- Discovery ------------------------------------------------------------------

/** RFC 9728. `resource` has to be the address typed into Claude, exactly. */
export function protectedResourceMetadata(base: string) {
  return {
    resource: `${base}${MCP_PATH}`,
    authorization_servers: [base],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Placemaker',
  }
}

/** RFC 8414. */
export function authorizationServerMetadata(base: string) {
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    scopes_supported: [SCOPE],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  }
}

/** The 401 header that tells Claude where to start signing in. */
export function wwwAuthenticate(base: string, invalidToken: boolean): string {
  const metadata = `resource_metadata="${base}/.well-known/oauth-protected-resource${MCP_PATH}"`
  return invalidToken ? `Bearer error="invalid_token", ${metadata}` : `Bearer ${metadata}`
}
