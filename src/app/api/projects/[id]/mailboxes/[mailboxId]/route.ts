import { NextResponse, after } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { logAudit } from '@/lib/audit'
import { summariseEmailEngagements } from '@/lib/engagement-ai'
import { isMailboxScope, mailboxRow } from '@/lib/mailbox-rules'
import { syncMailbox } from '@/lib/mailbox-sync'

export const runtime = 'nodejs'
export const maxDuration = 120

type Props = { params: Promise<{ id: string; mailboxId: string }> }

// PATCH - Change which emails a mailbox logs. The sync position is cleared so
// the next sync looks back over the mailbox again under the new setting
// (emails already logged are recognised and left alone).
export async function PATCH(request: Request, props: Props) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  const body = await request.json().catch(() => null)
  if (!isMailboxScope(body?.scope)) {
    return NextResponse.json({ error: 'scope must be "stakeholders" or "all"' }, { status: 400 })
  }
  const found = await prisma.projectMailbox.findFirst({ where: { id: params.mailboxId, projectId: params.id } })
  if (!found) return NextResponse.json({ error: 'Mailbox not found' }, { status: 404 })
  if (found.scope === body.scope) return NextResponse.json(mailboxRow(found))

  const mailbox = await prisma.projectMailbox.update({
    where: { id: found.id },
    data: { scope: body.scope, cursors: Prisma.DbNull },
  })
  await logAudit({
    projectId: params.id,
    action: 'mailbox.update',
    targetType: 'mailbox',
    targetId: mailbox.id,
    detail: { email: mailbox.email, scope: mailbox.scope },
  })
  after(async () => {
    const result = await syncMailbox(mailbox.id, 90_000)
    await summariseEmailEngagements({ ids: result.pending })
  })
  return NextResponse.json(mailboxRow(mailbox))
}

// DELETE - Disconnect a mailbox. Its saved password goes with it; emails
// already logged stay in the inbox and the stakeholder log.
export async function DELETE(request: Request, props: Props) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied

  const found = await prisma.projectMailbox.findFirst({
    where: { id: params.mailboxId, projectId: params.id },
    select: { id: true, email: true },
  })
  if (!found) return NextResponse.json({ error: 'Mailbox not found' }, { status: 404 })

  await prisma.projectMailbox.delete({ where: { id: found.id } })
  await logAudit({
    projectId: params.id,
    action: 'mailbox.remove',
    targetType: 'mailbox',
    targetId: found.id,
    detail: { email: found.email },
  })
  return NextResponse.json({ ok: true })
}
