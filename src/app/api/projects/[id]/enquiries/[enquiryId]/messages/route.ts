import { NextResponse, after } from 'next/server'
import crypto from 'crypto'
import { prisma } from '@/lib/db'
import { authorizeProject } from '@/lib/api-auth'
import { requireAuth } from '@/lib/permissions'
import { sendEnquiryReply } from '@/lib/email'
import { getProjectReplyAddress, inboundEmailEnabled } from '@/lib/email-identity'
import { logAudit } from '@/lib/audit'
import { parseCopiedRecipients, withSignature } from '@/lib/email-compose'
import { captureEmailEvents } from '@/lib/engagement-ai'
import { deliveryForEntry } from '@/lib/delivery-rules'
import { inboxSentFields, sentEmailFields } from '@/lib/delivery-tracking'
import {
  MailboxSendError, sendFromMailbox, sendingMailbox, threadReplyHeaders, type InboxSendResult,
} from '@/lib/mailbox-send'
import { messageEvent } from '@/lib/stakeholder-email-log'

// Sending from a connected inbox signs in to its mail server and then files a copy in Sent.
export const runtime = 'nodejs'
export const maxDuration = 60

// POST - Send a staff reply to an enquiry. Creates an outbound EnquiryMessage,
// emails the enquirer (plus any CC/BCC) with the sender's signature appended,
// and records the send outcome; delivery reports update it later
// (delivery-tracking.ts). With `fromMailboxId` the reply goes out from that
// connected project inbox instead of the project's Placemaker address
// (mailbox-send.ts): as typed, with no Placemaker address on it, and a send
// that fails saves nothing. Requires ADMIN.
export async function POST(
  request: Request,
  props: { params: Promise<{ id: string; enquiryId: string }> }
) {
  const params = await props.params;
  const denied = await authorizeProject(params.id, 'ADMIN')
  if (denied) return denied
  const user = await requireAuth()

  let enquiry = await prisma.enquiry.findFirst({
    where: { id: params.enquiryId, projectId: params.id },
    include: { project: { select: { name: true, emailLocalPart: true } } },
  })
  if (!enquiry) {
    return NextResponse.json({ error: 'Enquiry not found' }, { status: 404 })
  }

  const raw = await request.json().catch(() => ({}))
  const text = typeof raw.body === 'string' ? raw.body.trim() : ''
  if (!text) {
    return NextResponse.json({ error: 'Reply body is required' }, { status: 400 })
  }
  if (text.length > 10000) {
    return NextResponse.json({ error: 'Reply is too long (10,000 character limit)' }, { status: 400 })
  }
  const copied = parseCopiedRecipients(raw, enquiry.submitterEmail)
  if (copied.error) {
    return NextResponse.json({ error: copied.error }, { status: 400 })
  }

  const sender = await prisma.user.findUnique({ where: { id: user.id }, select: { emailSignature: true } })
  const sentBody = withSignature(text, sender?.emailSignature)

  const subject = /^re:/i.test(enquiry.subject) ? enquiry.subject : `Re: ${enquiry.subject}`

  const recipients = [enquiry.submitterEmail, ...copied.cc, ...copied.bcc]
  const fromMailboxId = typeof raw.fromMailboxId === 'string' && raw.fromMailboxId ? raw.fromMailboxId : null

  let inbox: { email: string; sent: InboxSendResult } | null = null
  let result: Awaited<ReturnType<typeof sendEnquiryReply>> | null = null
  if (fromMailboxId) {
    const mailbox = await sendingMailbox(params.id, fromMailboxId)
    if (!mailbox) {
      return NextResponse.json({ error: "Emails can't be sent from that inbox." }, { status: 400 })
    }
    try {
      const named = enquiry.submitterName && enquiry.submitterName !== enquiry.submitterEmail
      const sent = await sendFromMailbox(mailbox, {
        fromName: enquiry.project?.name ?? '',
        to: enquiry.submitterEmail,
        toName: named ? enquiry.submitterName : null,
        cc: copied.cc,
        bcc: copied.bcc,
        subject,
        body: sentBody,
        ...(await threadReplyHeaders(enquiry.id)),
      })
      inbox = { email: mailbox.email, sent }
    } catch (err) {
      if (err instanceof MailboxSendError) return NextResponse.json({ error: err.message }, { status: 502 })
      throw err
    }
  } else {
    // With inbound email configured, replies route back into this thread via a
    // tagged Reply-To (threadToken minted on first use); otherwise they go to
    // the responding admin's own inbox.
    if (inboundEmailEnabled() && enquiry.project?.emailLocalPart && !enquiry.threadToken) {
      enquiry = {
        ...enquiry,
        ...(await prisma.enquiry.update({
          where: { id: enquiry.id },
          data: { threadToken: crypto.randomBytes(8).toString('hex') },
        })),
      }
    }
    const threadReplyAddress =
      enquiry.threadToken && enquiry.project
        ? getProjectReplyAddress(enquiry.project, `e-${enquiry.threadToken}`)
        : null

    result = await sendEnquiryReply({
      to: enquiry.submitterEmail,
      toName: enquiry.submitterName,
      cc: copied.cc,
      bcc: copied.bcc,
      subject,
      body: sentBody,
      replyTo: threadReplyAddress ?? user.email ?? null,
      project: enquiry.project,
    })
  }

  // An email sent from the inbox keeps its Message-ID, which is how the copy
  // in Sent and the answers to it are recognised when the inbox is next read.
  const delivery = inbox
    ? {
        ...inboxSentFields(inbox.sent, recipients, inbox.sent.sentAt),
        sentFrom: inbox.email,
        messageId: inbox.sent.messageId,
        to: [enquiry.submitterEmail],
      }
    : sentEmailFields(result!, recipients)

  let message
  try {
    message = await prisma.enquiryMessage.create({
      data: {
        enquiryId: enquiry.id,
        direction: 'outbound',
        body: sentBody,
        authorName: user.name ?? null,
        authorEmail: user.email ?? null,
        ...delivery,
        cc: copied.cc,
        bcc: copied.bcc,
      },
    })
  } catch (err) {
    if (!inbox) throw err
    // It has gone, so it is still filed in Sent, and the person is told it went.
    console.error('Reply sent from a connected inbox could not be saved:', err)
    const saved = await inbox.sent.saveToSent()
    return NextResponse.json(
      { error: `The email was sent, but it could not be saved in Placemaker.${saved ? " A copy is in the inbox's Sent folder." : ''}` },
      { status: 500 }
    )
  }
  const savedToSent = inbox ? await inbox.sent.saveToSent() : null

  after(() => captureEmailEvents(params.id, [messageEvent(enquiry, message)]))

  // Sending a reply moves the enquiry along and marks it read.
  if (enquiry.status === 'new' || !enquiry.read) {
    await prisma.enquiry.update({
      where: { id: enquiry.id },
      data: { status: enquiry.status === 'new' ? 'open' : enquiry.status, read: true },
    })
  }

  await logAudit({
    projectId: params.id,
    action: 'enquiry.reply',
    targetType: 'enquiry',
    targetId: enquiry.id,
    detail: {
      messageId: message.id,
      deliveryStatus: delivery.deliveryStatus,
      cc: copied.cc.length,
      bcc: copied.bcc.length,
      ...(inbox ? { from: inbox.email, savedToSent } : {}),
    },
  })

  return NextResponse.json(
    {
      message: {
        id: message.id,
        direction: 'outbound' as const,
        body: message.body,
        authorName: message.authorName,
        authorEmail: message.authorEmail,
        deliveryStatus: message.deliveryStatus,
        delivery: deliveryForEntry(message),
        sentFrom: message.sentFrom,
        attachments: null,
        to: message.to,
        cc: message.cc,
        bcc: message.bcc,
        createdAt: message.createdAt,
        isOriginal: false,
      },
      delivery: result ? result.status : 'sent',
      // From a connected inbox: whether the copy reached its Sent folder, and who the mail server refused.
      savedToSent,
      refused: inbox ? inbox.sent.rejected.map(r => r.address) : [],
    },
    { status: 201 }
  )
}
