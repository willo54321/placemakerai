import { appBaseUrl } from '@/lib/password-reset'

/**
 * Where the connector is reached: the start of every address it hands to
 * Claude (discovery, sign-in, links to projects). In production that is the
 * configured site address, never something read from the request. Elsewhere it
 * is wherever the request came in, because a local NEXTAUTH_URL doesn't have
 * to be the address of the dev server.
 */
export function connectorBase(request: Request): string {
  return isProduction() ? appBaseUrl() : new URL(request.url).origin
}

/** The same, for a page, which has the request's headers but not the request. */
export function connectorBaseFromHeaders(headers: { get(name: string): string | null }): string {
  if (isProduction()) return appBaseUrl()
  return `${headers.get('x-forwarded-proto') ?? 'http'}://${headers.get('host') ?? 'localhost:3002'}`
}

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production'
}
