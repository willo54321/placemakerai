import { NextResponse, after } from 'next/server'
import { authorizeProject } from '@/lib/api-auth'
import { summariseEmailEngagements } from '@/lib/engagement-ai'
import { prisma } from '@/lib/db'
import { syncMailbox, syncProjectMailboxes } from '@/lib/mailbox-sync'
import { secretBoxEnabled } from '@/lib/secret-box'

export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * An open tab checks every minute (useMailboxSync). Mailboxes read more
 * recently than this are skipped, so each is read about once a minute however
 * many people have the tab open.
 */
const FRESH_FOR_MS = 45 * 1000

// POST - Bring the project's connected mailboxes up to date. Called while the
// Stakeholders or Enquiries tab is open (anyone with access; recently synced
// mailboxes are skipped) and by "Sync now" in Settings (`force`, admins).
// `changed` counts emails already in Placemaker that a bounce in the mailbox
// marked as not delivered.
// `more` means there was more mail than one request could read — call again;
// `failed` counts mailboxes that couldn't be read (the reason is on the mailbox).
// With `mailboxId` (admins) only that mailbox is read, and `error` says why it
// couldn't be — the "Connect a project inbox" flow runs a new mailbox's first
// sync this way; `busy` means another sync of it is already running.
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const body = await request.json().catch(() => null)
  const mailboxId = typeof body?.mailboxId === 'string' ? body.mailboxId : null
  const force = body?.force === true || Boolean(mailboxId)
  const denied = await authorizeProject(params.id, force ? 'ADMIN' : 'CLIENT')
  if (denied) return denied
  if (!secretBoxEnabled()) return NextResponse.json({ ingested: 0, changed: 0, more: false, failed: 0 })

  if (mailboxId) {
    const mailbox = await prisma.projectMailbox.findFirst({
      where: { id: mailboxId, projectId: params.id },
      select: { id: true },
    })
    if (!mailbox) return NextResponse.json({ error: 'Mailbox not found' }, { status: 404 })
    const result = await syncMailbox(mailbox.id, 40_000)
    if (result.pending.length) after(() => summariseEmailEngagements({ ids: result.pending }))
    return NextResponse.json({
      ingested: result.ingested,
      changed: result.changed,
      more: result.more,
      failed: result.error ? 1 : 0,
      busy: Boolean(result.busy),
      error: result.error ?? null,
    })
  }

  const result = await syncProjectMailboxes(params.id, {
    maxAgeMs: force ? undefined : FRESH_FOR_MS,
    budgetMs: 40_000,
  })
  if (result.pending.length) after(() => summariseEmailEngagements({ ids: result.pending }))
  return NextResponse.json({ ingested: result.ingested, changed: result.changed, more: result.more, failed: result.failed })
}
