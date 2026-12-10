import { randomUUID } from 'crypto'
import nodemailer from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer'
import { prisma } from './db'
import { escapeHtml } from './escape-html'
import { normaliseMessageId } from './inbound-email'
import {
  describeSendError, findSentFolder, mailboxDevInsecure, replyHeaders, smtpMailId, smtpServerFor,
} from './mailbox-rules'
import { MailboxConfigError, closeMailbox, connectionOf, openMailbox, resolvePublicHost } from './mailbox-sync'

// Sending from a connected project inbox: an email written in the Enquiries
// tab goes out through the mailbox's own mail server, signed in with the
// password saved when the inbox was connected, so it comes from the project's
// address (info@…) and answers to it come back to that inbox. That server
// keeps no copy of what it sends, so one is put in the mailbox's Sent folder.
//
// The email carries no Placemaker address: an answer goes to the inbox and
// reaches Placemaker when the inbox is next read (mailbox-sync.ts), where the
// Message-ID stored at sending threads it and tells the Sent copy apart from
// a new email. This never writes to the ProjectMailbox row, so a failed send
// doesn't touch the sync's own record of the mailbox.

export interface SendingMailbox {
  email: string
  host: string
  port: number
  username: string
  passwordEnc: string
}

export interface InboxEmail {
  /** Shown as the sender's name, beside the inbox's address. */
  fromName: string
  to: string
  toName?: string | null
  cc: string[]
  bcc: string[]
  subject: string
  body: string
  inReplyTo?: string | null
  references?: string[]
}

export interface InboxSendResult {
  /** The email's Message-ID as stored on its message, for threading and for recognising the Sent copy. */
  messageId: string
  /** The mail server's own id for the email — what a bounce will name. Null when it gave none. */
  mailId: string | null
  /** Recipients the mail server refused on the spot; the email went to the others. */
  rejected: { address: string; said: string | null }[]
  sentAt: Date
  /** Puts a copy in the mailbox's Sent folder; false when that didn't work. Never throws. */
  saveToSent: () => Promise<boolean>
}

/** A send that didn't happen, worded for the person who pressed Send. */
export class MailboxSendError extends Error {}

// What this server calls itself to the mail server: its public name.
function ownHostName(): string {
  try {
    return new URL(process.env.NEXTAUTH_URL ?? '').hostname || 'localhost'
  } catch {
    return 'localhost'
  }
}

// The body as typed, in the font an email written in a mail app would have.
function htmlBody(body: string): string {
  return `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.5; color: #1e293b; white-space: pre-wrap;">${escapeHtml(body)}</div>`
}

/**
 * Sends one email from a connected inbox. Throws MailboxSendError when it did
 * not go; a result means the mail server took it for at least one recipient.
 */
export async function sendFromMailbox(mailbox: SendingMailbox, email: InboxEmail): Promise<InboxSendResult> {
  const server = smtpServerFor(mailbox.host)
  if (!server) throw new MailboxSendError("Emails can't be sent from this inbox.")

  let connection
  let address: string
  try {
    connection = connectionOf(mailbox)
    address = await resolvePublicHost(server.host)
  } catch (err) {
    if (err instanceof MailboxConfigError) throw new MailboxSendError(err.message)
    throw err
  }

  const sentAt = new Date()
  const messageId = `<${randomUUID()}@${mailbox.email.slice(mailbox.email.lastIndexOf('@') + 1)}>`
  const message = {
    from: { name: email.fromName, address: mailbox.email },
    to: email.toName ? { name: email.toName, address: email.to } : email.to,
    cc: email.cc.length ? email.cc : undefined,
    bcc: email.bcc.length ? email.bcc : undefined,
    subject: email.subject,
    messageId,
    date: sentAt,
    inReplyTo: email.inReplyTo ?? undefined,
    references: email.references?.length ? email.references : undefined,
    text: email.body,
    html: htmlBody(email.body),
    disableFileAccess: true,
    disableUrlAccess: true,
  }

  const transport = nodemailer.createTransport({
    host: address,
    port: server.port,
    secure: server.secure,
    name: ownHostName(),
    auth: { user: connection.username, pass: connection.password },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    // Connected by address, so the certificate is checked against the server's name.
    tls: mailboxDevInsecure() ? { rejectUnauthorized: false } : { servername: server.host },
    disableFileAccess: true,
    disableUrlAccess: true,
  })

  let info
  try {
    info = await transport.sendMail(message)
  } catch (err) {
    const code = (err as { code?: string } | null)?.code
    console.error('Send from connected inbox failed:', code ?? err)
    throw new MailboxSendError(describeSendError(err))
  } finally {
    transport.close()
  }

  const rejected = (info.rejected ?? []).map(refused => ({
    address: refused,
    said: info.rejectedErrors?.find(error => error.recipient === refused)?.response ?? null,
  }))

  return {
    messageId: normaliseMessageId(messageId) ?? messageId,
    mailId: smtpMailId(info.response),
    rejected,
    sentAt,
    saveToSent: async () => {
      let client = null
      try {
        // The same email again, this time with its Bcc line: the sender's own copy shows who was blind-copied.
        const node = new MailComposer(message).compile()
        node.keepBcc = true
        const raw = await node.build()
        client = await openMailbox(connection)
        const folder = findSentFolder(await client.list())
        if (!folder) return false
        await client.append(folder, raw, ['\\Seen'], sentAt)
        return true
      } catch (err) {
        console.error('Could not save a copy to the Sent folder:', (err as { code?: string } | null)?.code ?? err)
        return false
      } finally {
        await closeMailbox(client)
      }
    },
  }
}

/** The connected inbox to send from, when it belongs to the project and can be sent from. */
export async function sendingMailbox(projectId: string, mailboxId: string): Promise<(SendingMailbox & { id: string }) | null> {
  const mailbox = await prisma.projectMailbox.findFirst({
    where: { id: mailboxId, projectId },
    select: { id: true, email: true, host: true, port: true, username: true, passwordEnc: true },
  })
  return mailbox && smtpServerFor(mailbox.host) ? mailbox : null
}

/** In-Reply-To and References for a new email in an existing thread. */
export async function threadReplyHeaders(enquiryId: string): Promise<{ inReplyTo: string | null; references: string[] }> {
  const enquiry = await prisma.enquiry.findUnique({
    where: { id: enquiryId },
    select: {
      channel: true,
      messageId: true,
      messages: { orderBy: { createdAt: 'asc' }, select: { direction: true, messageId: true } },
    },
  })
  if (!enquiry) return { inReplyTo: null, references: [] }
  // A thread the team started, or one logged from a mailbox (whose first email
  // is also its first message), did not begin with an email to the project.
  const startedByTeam = enquiry.channel === 'outbound' || enquiry.channel === 'copied'
  return replyHeaders(
    { direction: startedByTeam ? 'outbound' : 'inbound', messageId: enquiry.messageId },
    enquiry.messages
  )
}
