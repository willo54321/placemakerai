import { NextResponse } from 'next/server'
import { logAudit } from '@/lib/audit'
import { connectorBase, isProduction } from '@/lib/connector/base'
import { createGrant } from '@/lib/connector/grants'
import { clientAllowsRedirect, readClient, readConsentTicket, redirectBack } from '@/lib/connector/oauth'
import { getCurrentUser } from '@/lib/permissions'

// The Approve and Cancel buttons on /oauth/authorize. The page signed what it
// showed into a ticket; this acts on exactly that, for exactly the person it
// was shown to, and answers with where to send the browser next.
export async function POST(request: Request) {
  const base = connectorBase(request)
  // Pressed on our own page, not posted from someone else's.
  if (request.headers.get('origin') !== new URL(base).origin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Sign in to Placemaker first.' }, { status: 401 })
  if (user.systemRole !== 'SUPER_ADMIN') {
    return NextResponse.json({ error: 'Only a super admin can connect Claude.' }, { status: 403 })
  }

  const body = (await request.json().catch(() => null)) as { ticket?: unknown; decision?: unknown } | null
  const ticket = typeof body?.ticket === 'string' ? readConsentTicket(body.ticket) : null
  const client = ticket ? readClient(ticket.clientId) : null
  if (
    !ticket ||
    ticket.userId !== user.id ||
    !client ||
    !clientAllowsRedirect(client, ticket.redirectUri, isProduction())
  ) {
    return NextResponse.json(
      { error: 'This request has expired. Go back to Claude and connect again.' },
      { status: 400 }
    )
  }

  if (body?.decision !== 'approve') {
    return NextResponse.json({
      redirectTo: redirectBack(ticket.redirectUri, base, ticket.state, {
        error: 'access_denied',
        error_description: 'The request was declined',
      }),
    })
  }

  const code = await createGrant({
    userId: user.id,
    client,
    redirectUri: ticket.redirectUri,
    codeChallenge: ticket.codeChallenge,
  })
  await logAudit({
    action: 'connector.authorize',
    actor: { id: user.id, email: user.email },
    detail: { client: client.name ?? 'Claude', redirectHost: new URL(ticket.redirectUri).host },
  })
  return NextResponse.json({ redirectTo: redirectBack(ticket.redirectUri, base, ticket.state, { code }) })
}
