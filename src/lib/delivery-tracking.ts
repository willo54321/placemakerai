import { Prisma } from '@prisma/client'
import type { Resend } from 'resend'
import { prisma } from './db'
import {
  applyBounceMessage, applyReport, checkDue, initialRecipients, isUndeliveredStatus, overallStatus, parseRecipients,
  statusFromLastEvent, type DeliveryReport,
} from './delivery-rules'
import { getResend } from './email'
import { MAILBOX_PROVIDER_ID_PREFIX } from './mailbox-rules'

// Delivery tracking for emails sent from the Enquiries tab. The provider
// accepting an email says nothing about it arriving, so the send routes store
// the provider's id and the recipient list, and the status only moves when the
// provider reports back: by webhook (recordDeliveryReport, called from
// /api/inbound/resend) or, for a report that never came, by asking the
// provider when someone opens the thread (refreshPendingDeliveries). What a
// report means is decided in delivery-rules.ts.
//
// An email sent from a connected project inbox (mailbox-send.ts) is not
// followed this way: that mail server reports nothing. It is stored by
// inboxSentFields, and the only news of it is a bounce message arriving in the
// inbox, which the mailbox sync hands to recordMailboxBounce.

/**
 * The delivery fields to store on an email the Enquiries tab has just tried to
 * send to `addresses` (To, CC, BCC). Only an email that went out gets a
 * provider id and a recipient list; 'unsent' means sending isn't set up.
 */
export function sentEmailFields(
  result: { status: 'sent' | 'skipped' | 'failed'; id?: string | null },
  addresses: string[]
): { deliveryStatus: string; providerId?: string; deliveryRecipients?: Prisma.InputJsonValue } {
  if (result.status === 'skipped') return { deliveryStatus: 'unsent' }
  if (result.status === 'failed') return { deliveryStatus: 'failed' }
  if (!result.id) return { deliveryStatus: 'sent' }
  return {
    deliveryStatus: 'sent',
    providerId: result.id,
    deliveryRecipients: initialRecipients(addresses) as unknown as Prisma.InputJsonValue,
  }
}

/**
 * The delivery fields to store on an email that has just gone out through a
 * connected inbox's own mail server. `mailId` is that server's id for it, kept
 * so a bounce can be matched to it. Recipients the server refused on the spot
 * are recorded as not delivered straight away; the rest are simply "sent".
 */
export function inboxSentFields(
  sent: { mailId: string | null; rejected: { address: string; said: string | null }[] },
  addresses: string[],
  at = new Date()
): { deliveryStatus: string; providerId?: string; deliveryRecipients?: Prisma.InputJsonValue } {
  const providerId = sent.mailId ? { providerId: `${MAILBOX_PROVIDER_ID_PREFIX}${sent.mailId}` } : {}
  if (sent.rejected.length === 0) return { deliveryStatus: 'sent', ...providerId }
  const { recipients } = applyBounceMessage(initialRecipients(addresses), sent.rejected, at.toISOString())
  return {
    deliveryStatus: overallStatus(recipients),
    ...providerId,
    deliveryRecipients: recipients as unknown as Prisma.InputJsonValue,
  }
}

export interface DeliveryOutcome {
  /** 'unknown' when no stored email has the report's provider id. */
  result: 'unknown' | 'unchanged' | 'updated'
  /** Set by the report that showed the email did not get through. */
  undelivered?: { projectId: string; enquiryId: string; messageId: string; status: string }
}

/** Whether an email sent from the Enquiries tab has this provider id. */
export async function isTrackedEmail(providerId: string): Promise<boolean> {
  const found = await prisma.enquiryMessage.findFirst({ where: { providerId }, select: { id: true } })
  return found !== null
}

/** Records one report from the provider against the email it is about. */
export async function recordDeliveryReport(report: DeliveryReport): Promise<DeliveryOutcome> {
  return prisma.$transaction(async (tx): Promise<DeliveryOutcome> => {
    // Reports about one email arrive together (a delivery for each recipient,
    // a delivery and a bounce). This write changes nothing but holds the row,
    // so each report is applied to what the one before it left behind.
    const held = await tx.enquiryMessage.updateMany({
      where: { providerId: report.providerId },
      data: { providerId: report.providerId },
    })
    if (held.count === 0) return { result: 'unknown' }

    const message = await tx.enquiryMessage.findFirst({
      where: { providerId: report.providerId },
      select: {
        id: true,
        deliveryStatus: true,
        deliveryRecipients: true,
        enquiry: { select: { id: true, projectId: true, status: true } },
      },
    })
    if (!message) return { result: 'unknown' }

    const { recipients, changed } = applyReport(parseRecipients(message.deliveryRecipients) ?? [], report)
    if (!changed) return { result: 'unchanged' }

    const status = overallStatus(recipients)
    await tx.enquiryMessage.update({
      where: { id: message.id },
      data: { deliveryStatus: status, deliveryRecipients: recipients as unknown as Prisma.InputJsonValue },
    })
    if (!isUndeliveredStatus(status) || isUndeliveredStatus(message.deliveryStatus)) return { result: 'updated' }

    // The email has just turned out not to have arrived: the thread needs
    // someone's attention again, as it does when a reply comes in.
    const { enquiry } = message
    await tx.enquiry.update({
      where: { id: enquiry.id },
      data: { read: false, status: enquiry.status === 'closed' ? 'open' : enquiry.status },
    })
    return {
      result: 'updated',
      undelivered: { projectId: enquiry.projectId, enquiryId: enquiry.id, messageId: message.id, status },
    }
  })
}

/**
 * Records a bounce message found in a connected inbox against the email it is
 * about: the one that inbox's mail server gave this id when it was sent.
 * `failed` are the recipients the bounce says it did not reach. Reading the
 * same bounce twice changes nothing.
 */
export async function recordMailboxBounce(bounce: {
  projectId: string
  /** The mail server's id for the bounced email, as the bounce names it. */
  mailId: string
  failed: { address: string; said: string | null }[]
  at: Date
}): Promise<DeliveryOutcome> {
  const where = {
    providerId: `${MAILBOX_PROVIDER_ID_PREFIX}${bounce.mailId}`,
    sentFrom: { not: null },
    enquiry: { projectId: bounce.projectId },
  }
  return prisma.$transaction(async (tx): Promise<DeliveryOutcome> => {
    // Holds the row, as recordDeliveryReport does, so two syncs reading the
    // bounce together apply it one after the other.
    const held = await tx.enquiryMessage.updateMany({ where, data: { providerId: where.providerId } })
    if (held.count === 0) return { result: 'unknown' }

    const message = await tx.enquiryMessage.findFirst({
      where,
      select: {
        id: true,
        deliveryStatus: true,
        deliveryRecipients: true,
        to: true,
        cc: true,
        bcc: true,
        enquiry: { select: { id: true, projectId: true, status: true, submitterEmail: true } },
      },
    })
    if (!message) return { result: 'unknown' }

    const { enquiry } = message
    const current =
      parseRecipients(message.deliveryRecipients) ??
      initialRecipients([...(message.to.length ? message.to : [enquiry.submitterEmail]), ...message.cc, ...message.bcc])
    const { recipients, changed } = applyBounceMessage(current, bounce.failed, bounce.at.toISOString())
    if (!changed) return { result: 'unchanged' }

    const status = overallStatus(recipients)
    await tx.enquiryMessage.update({
      where: { id: message.id },
      data: { deliveryStatus: status, deliveryRecipients: recipients as unknown as Prisma.InputJsonValue },
    })
    if (!isUndeliveredStatus(status) || isUndeliveredStatus(message.deliveryStatus)) return { result: 'updated' }

    await tx.enquiry.update({
      where: { id: enquiry.id },
      data: { read: false, status: enquiry.status === 'closed' ? 'open' : enquiry.status },
    })
    return {
      result: 'updated',
      undelivered: { projectId: enquiry.projectId, enquiryId: enquiry.id, messageId: message.id, status },
    }
  })
}

/** Whether an email sent from a connected inbox has this mail-server id — the email a bounce naming it is about. */
export async function isInboxSentEmail(projectId: string, mailId: string): Promise<boolean> {
  const found = await prisma.enquiryMessage.findFirst({
    where: { providerId: `${MAILBOX_PROVIDER_ID_PREFIX}${mailId}`, sentFrom: { not: null }, enquiry: { projectId } },
    select: { id: true },
  })
  return found !== null
}

/** The fields of a thread message that decide whether to ask the provider about it. */
export interface TrackedMessage {
  id: string
  /** The connected inbox it was sent from, when it did not go through the provider. */
  sentFrom?: string | null
  deliveryStatus: string
  providerId: string | null
  deliveryRecipients: unknown
  deliveryCheckedAt: Date | null
  createdAt: Date
}

const LOOKUPS_PER_VIEW = 3
const LOOKUP_TIMEOUT_MS = 2000
// Statuses a later report can still settle.
const PENDING_STATUSES = ['sent', 'delayed', 'unconfirmed']

// A sending-only API key is not allowed to read emails back. Once the provider
// has said so, this server stops asking.
let lookupsRefused = false

/**
 * Asks the provider about the emails in a thread that are still waiting for a
 * delivery report — the fallback for a webhook report that was missed, or
 * for a webhook that isn't subscribed to delivery events. Only emails with one
 * recipient: a lookup says what last happened to an email, not to whom.
 * `messages` are oldest first. Returns whether any status changed.
 */
export async function refreshPendingDeliveries(messages: TrackedMessage[], now = Date.now()): Promise<boolean> {
  const client = getResend()
  if (!client || lookupsRefused) return false

  const due = messages
    .filter(message => {
      if (!message.providerId || message.sentFrom) return false
      if (PENDING_STATUSES.indexOf(message.deliveryStatus) === -1) return false
      if (parseRecipients(message.deliveryRecipients)?.length !== 1) return false
      return checkDue(message.createdAt.getTime(), message.deliveryCheckedAt?.getTime() ?? null, now)
    })
    .slice(-LOOKUPS_PER_VIEW)
  if (due.length === 0) return false

  const changes = await Promise.all(due.map(message => withinTime(lookUp(client, message, now))))
  return changes.some(Boolean)
}

async function lookUp(client: Resend, message: TrackedMessage, now: number): Promise<boolean> {
  if (!message.providerId) return false

  // Claim the lookup, so two people opening the thread together ask once.
  const claimed = await prisma.enquiryMessage.updateMany({
    where: { id: message.id, deliveryCheckedAt: message.deliveryCheckedAt },
    data: { deliveryCheckedAt: new Date(now) },
  })
  if (claimed.count === 0) return false

  const { data, error } = await client.emails.get(message.providerId)
  if (error) {
    if (error.name === 'restricted_api_key') lookupsRefused = true
    else console.error('Delivery lookup failed:', error)
    return false
  }

  const found = statusFromLastEvent(data?.last_event)
  if (!found) return false
  const outcome = await recordDeliveryReport({ providerId: message.providerId, recipients: [], ...found })
  return outcome.result === 'updated'
}

/** Opening a thread never waits long on the provider: a slow lookup is left to finish by itself. */
function withinTime(lookup: Promise<boolean>): Promise<boolean> {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), LOOKUP_TIMEOUT_MS)
    lookup.then(
      changed => {
        clearTimeout(timer)
        resolve(changed)
      },
      error => {
        clearTimeout(timer)
        console.error('Delivery lookup failed:', error)
        resolve(false)
      }
    )
  })
}
