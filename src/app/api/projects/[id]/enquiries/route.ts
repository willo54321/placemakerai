import { NextResponse, after } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { requireAuth } from '@/lib/permissions'
import { sendEnquiryReply } from '@/lib/email'
import { getProjectReplyAddress, inboundEmailEnabled } from '@/lib/email-identity'
import { parseCopiedRecipients, withSignature } from '@/lib/email-compose'
import { logAudit } from '@/lib/audit'
import { captureEmailEvents } from '@/lib/engagement-ai'
import { UNDELIVERED_STATUSES } from '@/lib/delivery-rules'
import { inboxSentFields, sentEmailFields } from '@/lib/delivery-tracking'
import { MAILBOX_EXTERNAL_ID_PREFIX } from '@/lib/mailbox-rules'
import { MailboxSendError, sendFromMailbox, sendingMailbox } from '@/lib/mailbox-send'
import { hasStoredFirstMessage, messageEvent } from '@/lib/stakeholder-email-log'
import { byLatestActivity } from './order'

// Sending from a connected inbox signs in to its mail server and then files a copy in Sent.
export const runtime = 'nodejs'
export const maxDuration = 60

// GET - List a project's enquiries for the desk inbox. Read access (CLIENT) is
// enough to view; mutations live on the per-enquiry route and require ADMIN.
// Returns a lightweight row per enquiry plus a message count and the time of
// the most recent reply, so the inbox can show unread/activity without loading
// every thread.
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'CLIENT')
  if (denied) return denied

  const enquiries = await prisma.enquiry.findMany({
    where: { projectId: params.id },
    orderBy: { createdAt: 'desc' },
    include: {
      messages: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { createdAt: true, direction: true },
      },
      _count: { select: { messages: true } },
    },
  })

  // Logged threads holding an email read from a connected inbox. Nobody copied
  // the project in on those, so the list names the inbox instead.
  const fromInbox = new Set(
    (
      await prisma.enquiryMessage.groupBy({
        by: ['enquiryId'],
        where: {
          externalId: { startsWith: MAILBOX_EXTERNAL_ID_PREFIX },
          enquiry: { projectId: params.id, channel: 'copied' },
        },
      })
    ).map(row => row.enquiryId)
  )

  const undelivered = await threadsLastEmailUndelivered(params.id)

  const rows = enquiries.map(enquiry => {
    const latest = enquiry.messages[0]
    return {
      id: enquiry.id,
      submitterName: enquiry.submitterName,
      submitterEmail: enquiry.submitterEmail,
      submitterOrg: enquiry.submitterOrg,
      subject: enquiry.subject,
      category: enquiry.category,
      status: enquiry.status,
      read: enquiry.read,
      assigneeId: enquiry.assigneeId,
      channel: enquiry.channel as 'form' | 'email' | 'outbound' | 'copied',
      fromInbox: fromInbox.has(enquiry.id),
      undelivered: undelivered.has(enquiry.id),
      // A team-started or copied thread's first message is the email itself, not a reply.
      replyCount: enquiry._count.messages - (hasStoredFirstMessage(enquiry.channel) ? 1 : 0),
      lastActivityAt: latest?.createdAt ?? enquiry.createdAt,
      createdAt: enquiry.createdAt,
    }
  })

  rows.sort(byLatestActivity)

  return NextResponse.json({ enquiries: rows })
}

// Threads where the latest email the team sent from Placemaker did not get
// through (bounced, failed, refused, or never sent). A later email that went
// out clears it; logged copies and seeded messages ('stored') don't count.
async function threadsLastEmailUndelivered(projectId: string): Promise<Set<string>> {
  const sentFromPlacemaker = { direction: 'outbound', externalId: null }
  const failed = await prisma.enquiryMessage.groupBy({
    by: ['enquiryId'],
    where: {
      ...sentFromPlacemaker,
      deliveryStatus: { in: UNDELIVERED_STATUSES },
      enquiry: { projectId },
    },
    _max: { createdAt: true },
  })
  if (failed.length === 0) return new Set()

  const latest = await prisma.enquiryMessage.groupBy({
    by: ['enquiryId'],
    where: {
      ...sentFromPlacemaker,
      deliveryStatus: { not: 'stored' },
      enquiryId: { in: failed.map(row => row.enquiryId) },
    },
    _max: { createdAt: true },
  })
  const latestAt = new Map(latest.map(row => [row.enquiryId, row._max.createdAt?.getTime()]))
  return new Set(
    failed
      .filter(row => row._max.createdAt && latestAt.get(row.enquiryId) === row._max.createdAt.getTime())
      .map(row => row.enquiryId)
  )
}

// POST - Start a new thread by emailing someone (e.g. a stakeholder) who
// hasn't contacted the project. Stored as an Enquiry with channel 'outbound'
// whose first message is the sent email, so replies thread back in exactly
// like enquiry replies. With `fromMailboxId` the email goes out from that
// connected project inbox (mailbox-send.ts) and the thread is only created
// once it has gone, so a send that fails leaves nothing behind. Requires ADMIN.
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied
  const user = await requireAuth()

  const project = await prisma.project.findUnique({
    where: { id: params.id },
    select: { name: true, emailLocalPart: true },
  })
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 })
  }

  const raw = await request.json().catch(() => ({}))
  const to = typeof raw.to === 'string' ? raw.to.trim().toLowerCase() : ''
  const toName = typeof raw.toName === 'string' ? raw.toName.trim().slice(0, 200) : ''
  const subject = typeof raw.subject === 'string' ? raw.subject.trim() : ''
  const text = typeof raw.body === 'string' ? raw.body.trim() : ''

  const errors: string[] = []
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) errors.push('to must be a valid email address')
  if (!subject) errors.push('subject is required')
  else if (subject.length > 300) errors.push('subject is too long (300 character limit)')
  if (!text) errors.push('body is required')
  else if (text.length > 10000) errors.push('body is too long (10,000 character limit)')
  const copied = parseCopiedRecipients(raw, to)
  if (copied.error) errors.push(copied.error)
  if (errors.length) {
    return NextResponse.json({ error: errors.join('; ') }, { status: 400 })
  }

  const sender = await prisma.user.findUnique({ where: { id: user.id }, select: { emailSignature: true } })
  const sentBody = withSignature(text, sender?.emailSignature)

  const recipients = [to, ...copied.cc, ...copied.bcc]
  const author = { authorName: user.name ?? null, authorEmail: user.email ?? null }
  const thread = {
    projectId: params.id,
    submitterName: toName || to,
    submitterEmail: to,
    subject,
    message: text,
    status: 'open',
    read: true,
    channel: 'outbound',
  }

  const fromMailboxId = typeof raw.fromMailboxId === 'string' && raw.fromMailboxId ? raw.fromMailboxId : null
  if (fromMailboxId) {
    const mailbox = await sendingMailbox(params.id, fromMailboxId)
    if (!mailbox) {
      return NextResponse.json({ error: "Emails can't be sent from that inbox." }, { status: 400 })
    }
    let sent
    try {
      sent = await sendFromMailbox(mailbox, {
        fromName: project.name,
        to,
        toName: toName || null,
        cc: copied.cc,
        bcc: copied.bcc,
        subject,
        body: sentBody,
      })
    } catch (err) {
      if (err instanceof MailboxSendError) return NextResponse.json({ error: err.message }, { status: 502 })
      throw err
    }

    // The Message-ID is how the copy in Sent and the answers to this email
    // are recognised when the inbox is next read.
    const delivery = inboxSentFields(sent, recipients, sent.sentAt)
    let enquiry
    try {
      enquiry = await prisma.enquiry.create({
        data: {
          ...thread,
          messages: {
            create: {
              direction: 'outbound',
              body: sentBody,
              ...author,
              ...delivery,
              sentFrom: mailbox.email,
              messageId: sent.messageId,
              to: [to],
              cc: copied.cc,
              bcc: copied.bcc,
            },
          },
        },
        include: { messages: true },
      })
    } catch (err) {
      // It has gone, so it is still filed in Sent, and the person is told it went.
      console.error('Email sent from a connected inbox could not be saved:', err)
      const saved = await sent.saveToSent()
      return NextResponse.json(
        { error: `The email was sent, but it could not be saved in Placemaker.${saved ? " A copy is in the inbox's Sent folder." : ''}` },
        { status: 500 }
      )
    }
    const savedToSent = await sent.saveToSent()
    const first = enquiry.messages[0]

    after(() => captureEmailEvents(params.id, [messageEvent(enquiry, first)]))

    await logAudit({
      projectId: params.id,
      action: 'enquiry.compose',
      targetType: 'enquiry',
      targetId: enquiry.id,
      detail: {
        deliveryStatus: delivery.deliveryStatus,
        cc: copied.cc.length,
        bcc: copied.bcc.length,
        from: mailbox.email,
        savedToSent,
      },
    })

    return NextResponse.json(
      { id: enquiry.id, delivery: 'sent', savedToSent, refused: sent.rejected.map(r => r.address) },
      { status: 201 }
    )
  }

  // Same reply routing as enquiry replies: a tagged Reply-To threads answers
  // back into this conversation when inbound email is configured.
  const threadToken = inboundEmailEnabled() && project.emailLocalPart
    ? crypto.randomBytes(8).toString('hex')
    : null

  const enquiry = await prisma.enquiry.create({ data: { ...thread, threadToken } })

  const result = await sendEnquiryReply({
    to,
    toName: toName || null,
    cc: copied.cc,
    bcc: copied.bcc,
    subject,
    body: sentBody,
    replyTo: (threadToken && getProjectReplyAddress(project, `e-${threadToken}`)) || user.email || null,
    project,
    kind: 'new',
  })
  const delivery = sentEmailFields(result, recipients)

  const message = await prisma.enquiryMessage.create({
    data: {
      enquiryId: enquiry.id,
      direction: 'outbound',
      body: sentBody,
      ...author,
      ...delivery,
      cc: copied.cc,
      bcc: copied.bcc,
    },
  })

  after(() => captureEmailEvents(params.id, [messageEvent(enquiry, message)]))

  await logAudit({
    projectId: params.id,
    action: 'enquiry.compose',
    targetType: 'enquiry',
    targetId: enquiry.id,
    detail: { deliveryStatus: delivery.deliveryStatus, cc: copied.cc.length, bcc: copied.bcc.length },
  })

  return NextResponse.json({ id: enquiry.id, delivery: result.status }, { status: 201 })
}
