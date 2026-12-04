import { prisma } from '@/lib/db'
import {
  ACCESS_TOKEN_TTL_S,
  CODE_TTL_S,
  OAuthError,
  REFRESH_REUSE_GRACE_S,
  REFRESH_TOKEN_TTL_S,
  SCOPE,
  hashToken,
  newToken,
  verifyPkce,
  type ConnectorClient,
} from './oauth'

// The stored half of the connector's sign-in: one ConnectorGrant per approval
// on the consent page, and the tokens issued under it. Disconnecting a grant
// (Claude connector page) kills every token it has ever issued.
//
// A grant only works while the person who approved it is a super admin — that
// is checked on every token exchange and every call, not just at approval.

const DAY_MS = 24 * 60 * 60 * 1000

export interface TokenResponse {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

function invalidGrant(): OAuthError {
  // One answer for every reason: a caller holding a bad code or token learns
  // nothing about why. Claude takes it as "sign in again".
  return new OAuthError('invalid_grant', 'The code or token is invalid, expired or has been disconnected')
}

/** Record an approval and return the one-time code Claude exchanges for tokens. */
export async function createGrant(args: {
  userId: string
  client: ConnectorClient
  redirectUri: string
  codeChallenge: string
}): Promise<string> {
  const code = newToken('pmc_ac_')
  const now = Date.now()
  await prisma.connectorGrant.create({
    data: {
      userId: args.userId,
      clientId: args.client.id,
      clientName: args.client.name,
      redirectUri: args.redirectUri,
      codeHash: hashToken(code),
      codeChallenge: args.codeChallenge,
      codeExpires: new Date(now + CODE_TTL_S * 1000),
    },
  })
  // Approvals whose code was never exchanged can't be used once it has expired.
  await prisma.connectorGrant
    .deleteMany({ where: { codeUsedAt: null, codeExpires: { lt: new Date(now - DAY_MS) } } })
    .catch(() => undefined)
  return code
}

export async function revokeGrant(grantId: string): Promise<boolean> {
  const [revoked] = await prisma.$transaction([
    prisma.connectorGrant.updateMany({ where: { id: grantId, revokedAt: null }, data: { revokedAt: new Date() } }),
    prisma.connectorToken.deleteMany({ where: { grantId } }),
  ])
  return revoked.count > 0
}

async function mintPair(grantId: string): Promise<TokenResponse> {
  const access = newToken('pmc_at_')
  const refresh = newToken('pmc_rt_')
  const now = Date.now()
  const refreshExpires = new Date(now + REFRESH_TOKEN_TTL_S * 1000)
  await prisma.$transaction([
    prisma.connectorToken.createMany({
      data: [
        { grantId, kind: 'access', hash: hashToken(access), expiresAt: new Date(now + ACCESS_TOKEN_TTL_S * 1000) },
        { grantId, kind: 'refresh', hash: hashToken(refresh), expiresAt: refreshExpires },
      ],
    }),
    prisma.connectorGrant.update({ where: { id: grantId }, data: { expiresAt: refreshExpires } }),
  ])
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_S,
    refresh_token: refresh,
    scope: SCOPE,
  }
}

/** The `authorization_code` grant. `clientId` and `redirectUri` must match when sent. */
export async function exchangeCode(args: {
  code: string
  codeVerifier: string
  clientId: string | null
  redirectUri: string | null
}): Promise<TokenResponse> {
  const grant = await prisma.connectorGrant.findUnique({
    where: { codeHash: hashToken(args.code) },
    include: { user: { select: { systemRole: true } } },
  })
  if (!grant) throw invalidGrant()
  if (grant.codeUsedAt) {
    // A code presented twice has been seen by someone it wasn't meant for —
    // whatever was issued from it goes too (RFC 6749 §4.1.2).
    await revokeGrant(grant.id)
    throw invalidGrant()
  }
  if (grant.revokedAt || grant.codeExpires.getTime() < Date.now()) throw invalidGrant()
  if (args.clientId && args.clientId !== grant.clientId) throw invalidGrant()
  if (args.redirectUri && args.redirectUri !== grant.redirectUri) throw invalidGrant()
  if (!verifyPkce(args.codeVerifier, grant.codeChallenge)) throw invalidGrant()
  if (grant.user.systemRole !== 'SUPER_ADMIN') {
    await revokeGrant(grant.id)
    throw invalidGrant()
  }

  // Two exchanges racing for the same code: only one may win.
  const claimed = await prisma.connectorGrant.updateMany({
    where: { id: grant.id, codeUsedAt: null },
    data: { codeUsedAt: new Date() },
  })
  if (claimed.count !== 1) {
    await revokeGrant(grant.id)
    throw invalidGrant()
  }
  return mintPair(grant.id)
}

/** The `refresh_token` grant. Every refresh replaces the refresh token as well. */
export async function refreshTokens(args: { refreshToken: string; clientId: string | null }): Promise<TokenResponse> {
  const row = await prisma.connectorToken.findUnique({
    where: { hash: hashToken(args.refreshToken) },
    include: { grant: { include: { user: { select: { systemRole: true } } } } },
  })
  if (!row || row.kind !== 'refresh') throw invalidGrant()
  const { grant } = row
  const now = Date.now()
  if (grant.revokedAt || row.expiresAt.getTime() < now) throw invalidGrant()
  if (args.clientId && args.clientId !== grant.clientId) throw invalidGrant()
  if (grant.user.systemRole !== 'SUPER_ADMIN') {
    await revokeGrant(grant.id)
    throw invalidGrant()
  }

  if (row.usedAt) {
    // Already exchanged. Straight afterwards it is a retry whose answer was
    // lost; any later and the token has been copied, so the connection ends.
    if (now - row.usedAt.getTime() > REFRESH_REUSE_GRACE_S * 1000) {
      await revokeGrant(grant.id)
      throw invalidGrant()
    }
  } else {
    // Losing this race to a simultaneous refresh is the retry case too.
    await prisma.connectorToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date(now) } })
  }

  await prisma.connectorToken
    .deleteMany({
      where: {
        grantId: grant.id,
        OR: [{ expiresAt: { lt: new Date(now) } }, { kind: 'refresh', usedAt: { lt: new Date(now - 7 * DAY_MS) } }],
      },
    })
    .catch(() => undefined)
  return mintPair(grant.id)
}

export interface ConnectorCaller {
  grantId: string
  user: { id: string; email: string; name: string | null }
}

/** Who a bearer token belongs to, or null when it can't be used. */
export async function authenticateAccessToken(token: string): Promise<ConnectorCaller | null> {
  if (token.indexOf('pmc_at_') !== 0) return null
  const row = await prisma.connectorToken.findUnique({
    where: { hash: hashToken(token) },
    include: {
      grant: { include: { user: { select: { id: true, email: true, name: true, systemRole: true } } } },
    },
  })
  const now = Date.now()
  if (!row || row.kind !== 'access' || row.expiresAt.getTime() <= now) return null
  const { grant } = row
  if (grant.revokedAt || grant.user.systemRole !== 'SUPER_ADMIN') return null

  // "Last used" on the connector page; a minute's precision is plenty.
  if (!grant.lastUsedAt || now - grant.lastUsedAt.getTime() > 60_000) {
    await prisma.connectorGrant
      .update({ where: { id: grant.id }, data: { lastUsedAt: new Date(now) } })
      .catch(() => undefined)
  }
  return { grantId: grant.id, user: { id: grant.user.id, email: grant.user.email, name: grant.user.name } }
}

/** Connections that can still be used, newest first. */
export async function listActiveGrants() {
  const grants = await prisma.connectorGrant.findMany({
    where: { revokedAt: null, codeUsedAt: { not: null }, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { name: true, email: true } } },
  })
  return grants.map(grant => ({
    id: grant.id,
    clientName: grant.clientName,
    redirectHost: new URL(grant.redirectUri).host,
    connectedBy: grant.user.name || grant.user.email,
    connectedAt: grant.createdAt,
    lastUsedAt: grant.lastUsedAt,
  }))
}
