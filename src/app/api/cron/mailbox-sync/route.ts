import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/db'
import { summariseEmailEngagements } from '@/lib/engagement-ai'
import { syncMailbox } from '@/lib/mailbox-sync'
import { secretBoxEnabled } from '@/lib/secret-box'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

const BUDGET_MS = 100_000

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

// Daily Vercel cron (see vercel.json): syncs every connected mailbox, least
// recently synced first, so the log keeps up even when nobody has the
// dashboard open. Vercel sends CRON_SECRET as a bearer token; without the
// variable set, nothing can call this.
export async function GET(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!secretBoxEnabled()) return NextResponse.json({ ok: true, mailboxes: 0 })

  const deadline = Date.now() + BUDGET_MS
  const mailboxes = await prisma.projectMailbox.findMany({
    orderBy: { lastSyncAt: { sort: 'asc', nulls: 'first' } },
    select: { id: true },
  })
  let synced = 0
  let ingested = 0
  let failed = 0
  for (const mailbox of mailboxes) {
    const left = deadline - Date.now()
    if (left < 10_000) break
    const result = await syncMailbox(mailbox.id, Math.min(left, 45_000))
    synced++
    ingested += result.ingested
    if (result.error) failed++
    await summariseEmailEngagements({ ids: result.pending })
  }
  return NextResponse.json({ ok: true, mailboxes: mailboxes.length, synced, ingested, failed })
}
