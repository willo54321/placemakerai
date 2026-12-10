import { NextResponse, after } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { getAuth } from '@/lib/auth'
import { authorizeProject } from '@/lib/api-auth'
import { logAudit } from '@/lib/audit'
import { getSenderDomain } from '@/lib/email-identity'
import { rateLimitResponse } from '@/lib/rate-limit'
import { summariseEmailEngagements } from '@/lib/engagement-ai'
import { HOSTINGER_IMAP_HOST, IMAP_PORT, MAX_MAILBOXES, isMailboxScope, mailboxRow } from '@/lib/mailbox-rules'
import { syncMailbox, testMailboxConnection } from '@/lib/mailbox-sync'
import { sealSecret, secretBoxEnabled } from '@/lib/secret-box'

export const runtime = 'nodejs'
export const maxDuration = 120

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// GET - The project's connected mailboxes, each with who connected it.
// `available` is false when the server has no key to encrypt mailbox passwords
// with, so none can be added. `projectAddress` is the project's Placemaker
// address — what an enquiry email goes out from unless an inbox is chosen.
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  const mailboxes = await prisma.projectMailbox.findMany({
    where: { projectId: params.id },
    orderBy: { createdAt: 'asc' },
    include: { connectedBy: { select: { name: true, email: true } } },
  })
  const project = await prisma.project.findUnique({ where: { id: params.id }, select: { emailLocalPart: true } })
  const domain = getSenderDomain()
  return NextResponse.json({
    available: secretBoxEnabled(),
    projectAddress: project?.emailLocalPart && domain ? `${project.emailLocalPart}@${domain}` : null,
    mailboxes: mailboxes.map(m => mailboxRow(m)),
  })
}

// POST - Connect a mailbox (or update the password of one already connected).
// The sign-in is tested before anything is saved; the first sync then runs
// after the response — unless the caller passes `sync: false` to run it
// itself and show its progress, as the "Connect a project inbox" flow does.
// A connected mailbox is always a project inbox, readable by everyone on the
// project — there is no such thing as one team member's own.
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied
  if (!secretBoxEnabled()) {
    return NextResponse.json({ error: 'Mailbox connections are not set up on this server.' }, { status: 503 })
  }
  const limited = await rateLimitResponse(request, 'mailbox-connect', 10, 60_000, params.id)
  if (limited) return limited

  const body = await request.json().catch(() => null)
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  const host = body?.provider === 'hostinger'
    ? HOSTINGER_IMAP_HOST
    : typeof body?.host === 'string' ? body.host.trim().toLowerCase() : ''
  const username = typeof body?.username === 'string' && body.username.trim() ? body.username.trim() : email
  const port = Number.isInteger(body?.port) ? body.port : IMAP_PORT

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'Enter the mailbox email address.' }, { status: 400 })
  }
  if (!password || password.length > 500) {
    return NextResponse.json({ error: 'Enter the mailbox password.' }, { status: 400 })
  }
  if (!host || host.length > 253) {
    return NextResponse.json({ error: 'Enter the mail server name.' }, { status: 400 })
  }

  const existing = await prisma.projectMailbox.findMany({
    where: { projectId: params.id },
    select: { email: true, scope: true },
  })
  const current = existing.find(m => m.email === email)
  const reconnecting = Boolean(current)
  if (!reconnecting && existing.length >= MAX_MAILBOXES) {
    return NextResponse.json({ error: `A project can have up to ${MAX_MAILBOXES} mailboxes.` }, { status: 400 })
  }
  const scope = isMailboxScope(body?.scope) ? body.scope : isMailboxScope(current?.scope) ? current.scope : 'stakeholders'

  const test = await testMailboxConnection({ host, port, username, password })
  if (!test.ok) return NextResponse.json({ error: test.error }, { status: 400 })

  const session = await getAuth()
  const credentials = { host, port, username, passwordEnc: sealSecret(password), scope, lastError: null }
  const mailbox = await prisma.projectMailbox.upsert({
    where: { projectId_email: { projectId: params.id, email } },
    create: { projectId: params.id, email, connectedById: session?.user?.id ?? null, ...credentials },
    update: {
      ...credentials,
      // A different scope means looking back over the mailbox again.
      ...(current && current.scope !== scope ? { cursors: Prisma.DbNull } : {}),
    },
    include: { connectedBy: { select: { name: true, email: true } } },
  })

  await logAudit({
    projectId: params.id,
    action: reconnecting ? 'mailbox.reconnect' : 'mailbox.connect',
    targetType: 'mailbox',
    targetId: mailbox.id,
    detail: { email, host, scope },
  })

  if (body?.sync !== false) {
    after(async () => {
      const result = await syncMailbox(mailbox.id, 90_000)
      await summariseEmailEngagements({ ids: result.pending })
    })
  }

  return NextResponse.json(mailboxRow(mailbox))
}
