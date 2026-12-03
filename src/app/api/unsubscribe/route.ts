import { prisma } from '@/lib/db'
import { NextResponse } from 'next/server'
import { rateLimitResponse } from '@/lib/rate-limit'

/**
 * Unsubscribe a mailing-list address by capability token.
 *
 * Two callers: the /unsubscribe confirmation page (JSON body { token }), and
 * mail clients doing RFC 8058 one-click unsubscribe, which POST a form body to
 * the List-Unsubscribe URL (?token=... query param). Accept both shapes.
 */
export async function POST(request: Request) {
  const limited = await rateLimitResponse(request, 'unsubscribe', 10, 60_000)
  if (limited) return limited

  let token = new URL(request.url).searchParams.get('token')
  if (!token) {
    const body = await request.json().catch(() => null)
    if (body && typeof body.token === 'string') token = body.token
  }

  if (!token) {
    return NextResponse.json({ error: 'Missing unsubscribe token' }, { status: 400 })
  }

  const subscriber = await prisma.subscriber.findUnique({
    where: { unsubscribeToken: token },
  })

  if (!subscriber) {
    return NextResponse.json({ error: 'Invalid unsubscribe link' }, { status: 404 })
  }

  if (subscriber.subscribed) {
    await prisma.subscriber.update({
      where: { id: subscriber.id },
      data: { subscribed: false, unsubscribedAt: new Date() },
    })
  }

  // Idempotent: an already-unsubscribed token still reports success.
  return NextResponse.json({ success: true })
}

/**
 * Describe the list a token identifies, so the confirmation page can name the
 * project and the address being unsubscribed. Read-only — link scanners
 * following this cannot change anything. Returns only what the token already
 * identifies. Its own rate-limit bucket so GET traffic cannot block the POST.
 */
/** "jane.smith@council.gov.uk" -> "ja…th@council.gov.uk". */
function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  if (at < 1) return '…'
  const local = email.slice(0, at)
  const domain = email.slice(at)
  if (local.length <= 3) return `${local[0]}…${domain}`
  return `${local.slice(0, 2)}…${local.slice(-2)}${domain}`
}

export async function GET(request: Request) {
  const limited = await rateLimitResponse(request, 'unsubscribe-info', 30, 60_000)
  if (limited) return limited

  const token = new URL(request.url).searchParams.get('token')
  if (!token) {
    return NextResponse.json({ error: 'Missing unsubscribe token' }, { status: 400 })
  }

  const subscriber = await prisma.subscriber.findUnique({
    where: { unsubscribeToken: token },
    select: { email: true, subscribed: true, project: { select: { name: true } } },
  })

  if (!subscriber) {
    return NextResponse.json({ error: 'Invalid unsubscribe link' }, { status: 404 })
  }

  return NextResponse.json({
    // Masked: this same URL goes in the List-Unsubscribe header, so mail
    // providers and corporate link scanners fetch it unattended. Enough for
    // the recipient to recognise which address they are leaving, without
    // spilling it into third-party logs.
    email: maskEmail(subscriber.email),
    projectName: subscriber.project.name,
    subscribed: subscriber.subscribed,
  })
}
