import { describe, it, expect } from 'vitest'
import {
  applyBounceMessage,
  applyReport,
  checkDue,
  deliveryForEntry,
  deliveryPollInterval,
  deliveryReportFromEvent,
  describeDelivery,
  initialRecipients,
  isEnquiryEmail,
  isRecentEvent,
  isUndeliveredStatus,
  overallStatus,
  parseRecipients,
  statusFromLastEvent,
  type DeliveryReport,
  type DeliveryView,
  type RecipientDelivery,
  type RecipientStatus,
} from './delivery-rules'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const SENT_AT = '2026-12-05T10:00:00.000Z'
const SENT = Date.parse(SENT_AT)
const AT = '2026-12-05T10:00:03.000Z'
const LATER = '2026-12-05T10:00:09.000Z'

const JO = 'jo@example.com'
const SAM = 'sam@example.com'
const ALEX = 'alex@example.com'

function report(status: DeliveryReport['status'], extra: Partial<DeliveryReport> = {}): DeliveryReport {
  return { providerId: 'em_1', status, recipients: [JO], at: AT, ...extra }
}

/** An automatic notice: a bounce that says no more than "transient". */
function notice(extra: Partial<DeliveryReport> = {}): DeliveryReport {
  return report('bounced', { soft: true, ...extra })
}

/** Applies reports in order and returns the recipients they leave behind. */
function after(start: RecipientDelivery[], ...reports: DeliveryReport[]): RecipientDelivery[] {
  return reports.reduce((recipients, next) => applyReport(recipients, next).recipients, start)
}

function view(recipients: RecipientDelivery[]): DeliveryView {
  return { status: overallStatus(recipients), tracked: true, recipients }
}

function untracked(status: string): DeliveryView {
  return { status, tracked: false, recipients: [] }
}

// The provider's documented example, with the fields this module reads.
function event(type: string, data: Record<string, unknown> = {}, createdAt = '2026-11-22T23:41:12.126Z') {
  return {
    type,
    created_at: createdAt,
    data: {
      created_at: '2026-11-22T23:41:11.894Z',
      email_id: '56761188-7520-42d8-8898-ff6fc54ce618',
      message_id: '<111-222-333@email.example.com>',
      from: 'Acme <onboarding@resend.dev>',
      to: ['delivered@resend.dev'],
      subject: 'Sending this example',
      tags: { category: 'enquiry' },
      ...data,
    },
  }
}

function bounce(type?: string, subType?: string, extra: Record<string, unknown> = {}) {
  return deliveryReportFromEvent(event('email.bounced', { bounce: { type, subType, ...extra } }))
}

describe('initialRecipients', () => {
  it('lists To, CC and BCC once each, lower-cased, in order', () => {
    expect(
      initialRecipients(['Jo@Example.com', SAM, 'Jo Bloggs <jo@example.com>', ' alex@example.com ', ''])
    ).toEqual([
      { address: JO, status: 'sent' },
      { address: SAM, status: 'sent' },
      { address: ALEX, status: 'sent' },
    ])
  })
})

describe('parseRecipients', () => {
  it('reads a stored list back', () => {
    const stored = [
      { address: JO, status: 'delivered', at: AT },
      { address: SAM, status: 'bounced', at: AT, detail: 'the email was too large', info: '552 5.3.4' },
    ]
    expect(parseRecipients(stored)).toEqual(stored)
  })

  it('drops entries that are not recipients', () => {
    expect(
      parseRecipients([
        { address: JO, status: 'delivered', at: 5, detail: null },
        { address: SAM, status: 'constructor' },
        { address: SAM, status: 'read' },
        { status: 'sent' },
        'jo@example.com',
        null,
      ])
    ).toEqual([{ address: JO, status: 'delivered' }])
  })

  it('is null for anything but a list', () => {
    for (const value of [null, undefined, {}, 'sent', 3]) {
      expect(parseRecipients(value)).toBeNull()
    }
  })
})

describe('deliveryReportFromEvent', () => {
  it('reads a delivery', () => {
    expect(deliveryReportFromEvent(event('email.delivered', { to: ['Delivered@Resend.dev'] }))).toEqual({
      providerId: '56761188-7520-42d8-8898-ff6fc54ce618',
      status: 'delivered',
      recipients: ['delivered@resend.dev'],
      at: '2026-11-22T23:41:12.126Z',
    })
  })

  it('takes the time the event was issued, in either format the provider uses', () => {
    const micro = deliveryReportFromEvent(event('email.delivered', {}, '2026-11-22T23:41:11.894719+00:00'))
    expect(micro?.at).toBe('2026-11-22T23:41:11.894Z')
    const offset = deliveryReportFromEvent(event('email.delivered', {}, '2026-11-23T00:41:12.126+01:00'))
    expect(offset?.at).toBe('2026-11-22T23:41:12.126Z')
  })

  it('leaves out a time it cannot read', () => {
    for (const createdAt of [undefined, 'yesterday', 1795391272]) {
      const read = deliveryReportFromEvent({ ...event('email.delivered'), created_at: createdAt })
      expect(read?.status).toBe('delivered')
      expect(read && 'at' in read).toBe(false)
    }
  })

  it('accepts a single recipient given as text', () => {
    expect(deliveryReportFromEvent(event('email.delivered', { to: 'Jo Bloggs <Jo@Example.com>' }))?.recipients).toEqual([JO])
    expect(deliveryReportFromEvent(event('email.delivered', { to: undefined }))?.recipients).toEqual([])
  })

  it('maps the other delivery events', () => {
    expect(deliveryReportFromEvent(event('email.delivery_delayed'))?.status).toBe('delayed')
    expect(deliveryReportFromEvent(event('email.complained'))?.status).toBe('complained')
  })

  it('ignores events that say nothing about delivery', () => {
    for (const type of ['email.sent', 'email.received', 'email.opened', 'email.clicked', 'email.scheduled', 'contact.created']) {
      expect(deliveryReportFromEvent(event(type)), type).toBeNull()
    }
  })

  it('ignores an event without an email id', () => {
    expect(deliveryReportFromEvent(event('email.delivered', { email_id: undefined }))).toBeNull()
    expect(deliveryReportFromEvent(event('email.delivered', { email_id: 7 }))).toBeNull()
    for (const value of [null, 'email.delivered', [], { type: 'email.delivered' }, { type: 'email.delivered', data: [] }]) {
      expect(deliveryReportFromEvent(value)).toBeNull()
    }
  })

  describe('bounces', () => {
    it('counts a permanent bounce as a failure, in default words', () => {
      const read = bounce('Permanent', 'General', { message: "The recipient's email provider sent a hard bounce message." })
      expect(read).toEqual({
        providerId: '56761188-7520-42d8-8898-ff6fc54ce618',
        status: 'bounced',
        recipients: ['delivered@resend.dev'],
        at: '2026-11-22T23:41:12.126Z',
      })
    })

    it('says why when the provider names a reason', () => {
      expect(bounce('Transient', 'MailboxFull')?.detail).toBe("the recipient's mailbox is full")
      expect(bounce('Transient', 'MessageTooLarge')?.detail).toBe('the email was too large')
      expect(bounce('Transient', 'ContentRejected')?.detail).toBe("the recipient's mail server rejected the content")
      expect(bounce('Temporary', 'AttachmentRejected')?.detail).toBe("the recipient's mail server rejected an attachment")
      expect(bounce('Permanent', 'Suppressed')?.detail).toBe('earlier emails to this address bounced or were reported as spam')
      expect(bounce('Permanent', 'OnAccountSuppressionList')?.detail).toBe(
        'earlier emails to this address bounced or were reported as spam'
      )
    })

    it('does not claim the address is wrong for NoEmail', () => {
      const read = bounce('Permanent', 'NoEmail', { message: 'It was not possible to retrieve the recipient email address.' })
      expect(read?.soft).toBeUndefined()
      expect(read?.detail).toBeUndefined()
      expect(read?.info).toBeUndefined()
    })

    it('treats a bounce that names a reason as real even when transient', () => {
      for (const subType of ['MailboxFull', 'MessageTooLarge', 'ContentRejected', 'AttachmentRejected', 'SomethingNew']) {
        expect(bounce('Transient', subType)?.soft, subType).toBeUndefined()
      }
    })

    it('treats a bare transient or undetermined bounce as an automatic notice', () => {
      expect(bounce('Transient', 'General')?.soft).toBe(true)
      expect(bounce('transient', 'general')?.soft).toBe(true)
      expect(bounce('Temporary', 'General')?.soft).toBe(true)
      expect(bounce('Transient')?.soft).toBe(true)
      expect(bounce('Undetermined', 'Undetermined')?.soft).toBe(true)
      expect(bounce('Transient', 'General')?.status).toBe('bounced')
    })

    it('fails closed on a bounce it cannot classify', () => {
      expect(deliveryReportFromEvent(event('email.bounced'))?.soft).toBeUndefined()
      expect(deliveryReportFromEvent(event('email.bounced', { bounce: 'gone' }))?.soft).toBeUndefined()
      expect(bounce(undefined, 'General')?.soft).toBeUndefined()
      expect(bounce('Mystery', 'General')?.soft).toBeUndefined()
      expect(bounce('Permanent')?.status).toBe('bounced')
    })

    it("keeps the mail server's own words", () => {
      const code = 'smtp; 550 5.5.0 Requested action not taken: mailbox unavailable'
      expect(bounce('Permanent', 'General', { diagnosticCode: [code, 'second'] })?.info).toBe(code)
      expect(bounce('Permanent', 'General', { diagnosticCode: code })?.info).toBe(code)
      expect(bounce('Transient', 'General', { diagnosticCode: [code] })).toMatchObject({ soft: true, info: code })
    })

    it("falls back to the provider's message only for a reason it has no words for", () => {
      expect(bounce('Permanent', 'MessageRejected', { message: 'Rejected by policy.' })?.info).toBe('Rejected by policy.')
      expect(bounce('Permanent', 'constructor', { message: 'Odd one.' })).toMatchObject({ info: 'Odd one.' })
      expect(bounce('Permanent', 'constructor')?.detail).toBeUndefined()
      expect(bounce('Transient', 'MailboxFull', { message: 'The inbox was full.' })?.info).toBeUndefined()
      expect(bounce('Transient', 'General', { message: 'A general bounce.' })?.info).toBeUndefined()
    })

    it('trims a long reply to one short line', () => {
      const info = bounce('Permanent', 'General', { diagnosticCode: [`550  rejected\n${'x'.repeat(400)}`] })?.info ?? ''
      expect(info.length).toBe(300)
      expect(info.startsWith('550 rejected x')).toBe(true)
      expect(info.endsWith('…')).toBe(true)
    })
  })

  it('reads an email the provider could not send', () => {
    const quota = deliveryReportFromEvent(event('email.failed', { failed: { reason: 'reached_daily_quota' } }))
    expect(quota).toMatchObject({ status: 'failed', detail: "today's sending limit was reached" })
    expect(quota?.info).toBeUndefined()

    const other = deliveryReportFromEvent(event('email.failed', { failed: { reason: 'domain_not_verified' } }))
    expect(other).toMatchObject({ status: 'failed', info: 'domain not verified' })
    expect(other?.detail).toBeUndefined()

    const bare = deliveryReportFromEvent(event('email.failed', { failed: { reason: 'constructor' } }))
    expect(bare?.detail).toBeUndefined()
    expect(deliveryReportFromEvent(event('email.failed'))).toMatchObject({ status: 'failed' })
  })

  it('reads an email the provider refused to send', () => {
    const read = deliveryReportFromEvent(
      event('email.suppressed', { suppressed: { message: 'On the suppression list.', type: 'OnAccountSuppressionList' } })
    )
    expect(read).toMatchObject({
      status: 'suppressed',
      detail: 'earlier emails to this address bounced or were reported as spam',
    })
  })
})

describe('statusFromLastEvent', () => {
  it('reads a delivery from a lookup', () => {
    for (const lastEvent of ['delivered', 'opened', 'clicked']) {
      expect(statusFromLastEvent(lastEvent), lastEvent).toEqual({ status: 'delivered' })
    }
  })

  it('treats a looked-up bounce as unclassified', () => {
    expect(statusFromLastEvent('bounced')).toEqual({ status: 'bounced', soft: true })
  })

  it('reads the other outcomes', () => {
    expect(statusFromLastEvent('delivery_delayed')).toEqual({ status: 'delayed' })
    expect(statusFromLastEvent('complained')).toEqual({ status: 'complained' })
    expect(statusFromLastEvent('failed')).toEqual({ status: 'failed' })
    expect(statusFromLastEvent('suppressed')).toEqual({ status: 'suppressed' })
  })

  it('has nothing to record while the email is still on its way', () => {
    for (const lastEvent of ['sent', 'queued', 'scheduled', 'canceled', 'unheard_of', undefined, null]) {
      expect(statusFromLastEvent(lastEvent)).toBeNull()
    }
  })
})

describe('isEnquiryEmail', () => {
  it('recognises the tag as a webhook sends it and as a lookup returns it', () => {
    expect(isEnquiryEmail(event('email.delivered'))).toBe(true)
    expect(isEnquiryEmail(event('email.delivered', { tags: [{ name: 'category', value: 'enquiry' }] }))).toBe(true)
  })

  it('leaves other mail alone', () => {
    expect(isEnquiryEmail(event('email.delivered', { tags: undefined }))).toBe(false)
    expect(isEnquiryEmail(event('email.delivered', { tags: { category: 'campaign' } }))).toBe(false)
    expect(isEnquiryEmail(event('email.delivered', { tags: [{ name: 'category', value: 'campaign' }] }))).toBe(false)
    expect(isEnquiryEmail(event('email.delivered', { tags: 'enquiry' }))).toBe(false)
    expect(isEnquiryEmail(null)).toBe(false)
  })
})

describe('isRecentEvent', () => {
  const issued = Date.parse('2026-11-22T23:41:12.126Z')

  it('is true for a couple of minutes after the event', () => {
    expect(isRecentEvent(event('email.delivered'), issued + 5000)).toBe(true)
    expect(isRecentEvent(event('email.delivered'), issued + 2 * MINUTE)).toBe(true)
    expect(isRecentEvent(event('email.delivered'), issued - 30 * 1000)).toBe(true)
  })

  it('is false once a retry is that late, or when the event is undated', () => {
    expect(isRecentEvent(event('email.delivered'), issued + 5 * MINUTE)).toBe(false)
    expect(isRecentEvent({ ...event('email.delivered'), created_at: undefined }, issued)).toBe(false)
    expect(isRecentEvent(event('email.delivered', {}, 'soon'), issued)).toBe(false)
    expect(isRecentEvent(null, issued)).toBe(false)
  })
})

describe('applyReport — one recipient', () => {
  const waiting = initialRecipients([JO])

  it('records a delivery', () => {
    expect(applyReport(waiting, report('delivered'))).toEqual({
      recipients: [{ address: JO, status: 'delivered', at: AT }],
      changed: true,
    })
  })

  it('does nothing when the same report arrives twice', () => {
    const once = after(waiting, report('delivered'))
    const twice = applyReport(once, report('delivered', { at: LATER }))
    expect(twice.changed).toBe(false)
    expect(twice.recipients).toEqual(once)
  })

  it('fills in the time a lookup could not give', () => {
    const looked = after(waiting, report('delivered', { recipients: [], at: undefined }))
    expect(looked).toEqual([{ address: JO, status: 'delivered' }])
    expect(applyReport(looked, report('delivered'))).toEqual({
      recipients: [{ address: JO, status: 'delivered', at: AT }],
      changed: true,
    })
  })

  it('takes a report that names another address: there is only one recipient it can be about', () => {
    expect(after(waiting, report('delivered', { recipients: ['jo+alias@example.com'] }))).toEqual([
      { address: JO, status: 'delivered', at: AT },
    ])
  })

  it('ignores a delay reported after the delivery', () => {
    const done = after(waiting, report('delivered'))
    expect(applyReport(done, report('delayed', { at: LATER })).changed).toBe(false)
  })

  it('moves from delayed to delivered', () => {
    expect(after(waiting, report('delayed'), report('delivered', { at: LATER }))).toEqual([
      { address: JO, status: 'delivered', at: LATER },
    ])
  })

  it('lets a real bounce override a delivery, in either order', () => {
    const hard = report('bounced', { at: LATER, detail: "the recipient's mailbox is full" })
    const expected = [{ address: JO, status: 'bounced', at: LATER, detail: "the recipient's mailbox is full" }]
    expect(after(waiting, report('delivered'), hard)).toEqual(expected)
    expect(after(waiting, hard, report('delivered'))).toEqual(expected)
  })

  it('keeps the first failure', () => {
    const bounced = after(waiting, report('bounced', { info: '550 no such user' }))
    const again = applyReport(bounced, report('failed', { at: LATER, detail: "today's sending limit was reached" }))
    expect(again.changed).toBe(false)
    expect(again.recipients[0].status).toBe('bounced')
  })

  it('records a spam complaint over a delivery, and not the other way round', () => {
    const complained = after(waiting, report('delivered'), report('complained', { at: LATER }))
    expect(complained).toEqual([{ address: JO, status: 'complained', at: LATER }])
    expect(applyReport(complained, report('delivered')).changed).toBe(false)
  })

  describe('automatic notices', () => {
    it('changes nothing after a delivery (an out-of-office reply)', () => {
      const done = after(waiting, report('delivered'))
      const noticed = applyReport(done, notice({ at: LATER }))
      expect(noticed.changed).toBe(false)
      expect(noticed.recipients).toEqual(done)
    })

    it('leaves the delivery unconfirmed when nothing else has been heard', () => {
      expect(after(waiting, notice({ info: '250 auto-reply' }))).toEqual([
        { address: JO, status: 'unconfirmed', at: AT, info: '250 auto-reply' },
      ])
    })

    it('is settled by a delivery that arrives afterwards', () => {
      expect(after(waiting, notice({ info: '250 auto-reply' }), report('delivered', { at: LATER }))).toEqual([
        { address: JO, status: 'delivered', at: LATER },
      ])
    })

    it('does nothing the second time', () => {
      const noticed = after(waiting, notice())
      expect(applyReport(noticed, notice({ at: LATER })).changed).toBe(false)
    })

    it('means the provider gave up when the email was being retried', () => {
      expect(after(waiting, report('delayed'), notice({ at: LATER }))).toEqual([
        { address: JO, status: 'bounced', at: LATER, detail: 'it could not be delivered after repeated attempts' },
      ])
    })

    it('does not soften a failure already recorded', () => {
      const bounced = after(waiting, report('bounced', { detail: 'the email was too large' }))
      expect(applyReport(bounced, notice({ at: LATER })).changed).toBe(false)
    })

    it('never becomes a failure on its own, however often it is looked up', () => {
      const looked = { providerId: 'em_1', status: 'bounced' as const, recipients: [], soft: true }
      const result = after(waiting, looked, looked, looked)
      expect(result).toEqual([{ address: JO, status: 'unconfirmed' }])
    })
  })
})

describe('applyReport — several recipients', () => {
  const waiting = initialRecipients([JO, SAM, ALEX])

  it('moves only the recipient the report names', () => {
    expect(after(waiting, report('delivered', { recipients: ['Sam <SAM@example.com>'] }))).toEqual([
      { address: JO, status: 'sent' },
      { address: SAM, status: 'delivered', at: AT },
      { address: ALEX, status: 'sent' },
    ])
  })

  it('ignores good news that names nobody', () => {
    for (const status of ['delivered', 'delayed', 'complained'] as const) {
      const result = applyReport(waiting, report(status, { recipients: [] }))
      expect(result.changed, status).toBe(false)
      expect(result.recipients).toEqual(waiting)
    }
  })

  it('counts a failure that names nobody against everyone', () => {
    const result = applyReport(waiting, report('failed', { recipients: [], detail: "today's sending limit was reached" }))
    expect(result.changed).toBe(true)
    expect(result.recipients.map(recipient => recipient.status)).toEqual(['failed', 'failed', 'failed'])
  })

  it('applies an unnamed automatic notice only to recipients still waiting', () => {
    const start = after(waiting, report('delivered', { recipients: [JO] }))
    expect(after(start, notice({ recipients: [], at: LATER })).map(recipient => recipient.status)).toEqual([
      'delivered',
      'unconfirmed',
      'unconfirmed',
    ])
  })

  it('adds a real failure for an address that is not on the list', () => {
    const result = applyReport(waiting, report('bounced', { recipients: ['other@example.com'] }))
    expect(result.changed).toBe(true)
    expect(result.recipients).toEqual([...waiting, { address: 'other@example.com', status: 'bounced', at: AT }])
    expect(overallStatus(result.recipients)).toBe('bounced')
  })

  it('ignores anything else about an address that is not on the list', () => {
    for (const other of [report('delivered', { recipients: ['other@example.com'] }), notice({ recipients: ['other@example.com'] })]) {
      const result = applyReport(waiting, other)
      expect(result.changed).toBe(false)
      expect(result.recipients).toEqual(waiting)
    }
  })

  it('confirms the email once every recipient is confirmed, whatever the order', () => {
    const reports = [JO, SAM, ALEX].map(address => report('delivered', { recipients: [address] }))
    expect(overallStatus(after(waiting, reports[2], reports[0]))).toBe('sent')
    expect(overallStatus(after(waiting, reports[2], reports[0], reports[1]))).toBe('delivered')
    expect(overallStatus(after(waiting, reports[1], reports[1], reports[1]))).toBe('sent')
  })

  it('handles a list that was never stored', () => {
    expect(applyReport([], report('delivered'))).toEqual({ recipients: [], changed: false })
    expect(applyReport([], report('bounced')).recipients).toEqual([{ address: JO, status: 'bounced', at: AT }])
    expect(applyReport([], report('bounced', { recipients: [] }))).toEqual({ recipients: [], changed: false })
  })
})

describe('overallStatus', () => {
  const of = (...statuses: RecipientDelivery['status'][]) =>
    overallStatus(statuses.map((status, index) => ({ address: `r${index}@example.com`, status })))

  it('is delivered only when every recipient is', () => {
    expect(of('delivered')).toBe('delivered')
    expect(of('delivered', 'delivered', 'delivered')).toBe('delivered')
    expect(of('delivered', 'sent')).toBe('sent')
    expect(of('delivered', 'delayed', 'sent')).toBe('delayed')
    expect(of('delivered', 'unconfirmed')).toBe('unconfirmed')
  })

  it('puts a failure first', () => {
    expect(of('delivered', 'bounced', 'sent')).toBe('bounced')
    expect(of('delivered', 'failed')).toBe('failed')
    expect(of('delayed', 'suppressed')).toBe('suppressed')
    expect(of('failed', 'bounced')).toBe('bounced')
  })

  it('reports a spam complaint once everything has arrived', () => {
    expect(of('delivered', 'complained')).toBe('complained')
    expect(of('sent', 'complained')).toBe('sent')
  })

  it('is still only sent when there is no list', () => {
    expect(overallStatus([])).toBe('sent')
  })
})

describe('isUndeliveredStatus', () => {
  it('is true for an email that did not get through', () => {
    for (const status of ['bounced', 'failed', 'suppressed', 'unsent']) {
      expect(isUndeliveredStatus(status), status).toBe(true)
    }
    for (const status of ['stored', 'sent', 'delayed', 'unconfirmed', 'delivered', 'complained', 'constructor']) {
      expect(isUndeliveredStatus(status), status).toBe(false)
    }
  })
})

describe('checkDue', () => {
  it('waits a few seconds for the report to arrive by itself', () => {
    expect(checkDue(SENT, null, SENT + 2000)).toBe(false)
    expect(checkDue(SENT, null, SENT + 5000)).toBe(true)
  })

  it('leaves longer between lookups as the email gets older', () => {
    // 20 seconds old: at least 10 seconds apart
    expect(checkDue(SENT, SENT + 14 * 1000, SENT + 20 * 1000)).toBe(false)
    expect(checkDue(SENT, SENT + 9 * 1000, SENT + 20 * 1000)).toBe(true)
    // two hours old: half an hour apart
    expect(checkDue(SENT, SENT + 2 * HOUR - 20 * MINUTE, SENT + 2 * HOUR)).toBe(false)
    expect(checkDue(SENT, SENT + 2 * HOUR - 31 * MINUTE, SENT + 2 * HOUR)).toBe(true)
    // three days old: six hours apart
    expect(checkDue(SENT, SENT + 3 * DAY - 5 * HOUR, SENT + 3 * DAY)).toBe(false)
    expect(checkDue(SENT, SENT + 3 * DAY - 7 * HOUR, SENT + 3 * DAY)).toBe(true)
  })

  it('stops once the provider no longer holds the email', () => {
    expect(checkDue(SENT, null, SENT + 28 * DAY)).toBe(true)
    expect(checkDue(SENT, null, SENT + 30 * DAY)).toBe(false)
  })
})

describe('deliveryForEntry', () => {
  const sent = { direction: 'outbound', externalId: null, deliveryStatus: 'sent', providerId: 'em_1' }

  it('has nothing to say about mail Placemaker did not send', () => {
    expect(deliveryForEntry({ direction: 'inbound', deliveryStatus: 'delivered' })).toBeNull()
    // A team email logged from a connected inbox or a CC.
    expect(deliveryForEntry({ direction: 'outbound', externalId: 'imap:1:INBOX.Sent:7', deliveryStatus: 'delivered' })).toBeNull()
  })

  it('follows an email sent with a recipient list', () => {
    const recipients = initialRecipients([JO])
    expect(deliveryForEntry({ ...sent, deliveryRecipients: recipients })).toEqual({
      status: 'sent',
      tracked: true,
      recipients,
    })
  })

  it('does not follow an email sent before delivery tracking', () => {
    expect(deliveryForEntry({ direction: 'outbound', deliveryStatus: 'sent' })).toEqual({
      status: 'sent',
      tracked: false,
      recipients: [],
    })
    expect(deliveryForEntry({ ...sent, deliveryRecipients: null })?.tracked).toBe(false)
    expect(deliveryForEntry({ ...sent, providerId: null, deliveryRecipients: initialRecipients([JO]) })?.tracked).toBe(false)
  })

  it('does not follow an email sent from a connected inbox', () => {
    const fromInbox = { ...sent, providerId: 'mailbox:46fde289f2f811f1807bbc241197fd05', sentFrom: 'info@example.org' }
    expect(deliveryForEntry(fromInbox)).toEqual({ status: 'sent', tracked: false, recipients: [] })
    // Once a bounce message has named who it did not reach, the list is passed on.
    const recipients: RecipientDelivery[] = [{ address: JO, status: 'bounced', at: AT }]
    expect(deliveryForEntry({ ...fromInbox, deliveryStatus: 'bounced', deliveryRecipients: recipients })).toEqual({
      status: 'bounced',
      tracked: false,
      recipients,
    })
  })
})

describe('applyBounceMessage', () => {
  const SAID = '550 5.1.1 <jo@example.com>: Recipient address rejected: User unknown in virtual mailbox table'

  it('marks the recipient the bounce names', () => {
    const { recipients, changed } = applyBounceMessage(initialRecipients([JO, SAM]), [{ address: JO, said: SAID }], AT)
    expect(changed).toBe(true)
    expect(recipients).toEqual([
      { address: JO, status: 'bounced', at: AT, info: SAID },
      { address: SAM, status: 'sent' },
    ])
    expect(overallStatus(recipients)).toBe('bounced')
  })

  it('matches addresses whatever their case', () => {
    const { recipients } = applyBounceMessage(initialRecipients([JO]), [{ address: 'Jo@Example.com', said: null }])
    expect(recipients).toEqual([{ address: JO, status: 'bounced' }])
  })

  it('changes nothing when the same bounce is read again', () => {
    const first = applyBounceMessage(initialRecipients([JO, SAM]), [{ address: JO, said: SAID }], AT)
    const again = applyBounceMessage(first.recipients, [{ address: JO, said: 'something else' }], LATER)
    expect(again.changed).toBe(false)
    expect(again.recipients).toEqual(first.recipients)
  })

  it('counts a bounce under another address against the only recipient', () => {
    const { recipients, changed } = applyBounceMessage(initialRecipients([JO]), [{ address: 'forwarded@example.net', said: null }], AT)
    expect(changed).toBe(true)
    expect(recipients).toEqual([{ address: JO, status: 'bounced', at: AT }])
  })

  it('adds an address that is not on a longer list', () => {
    const { recipients } = applyBounceMessage(
      initialRecipients([JO, SAM]),
      [{ address: 'forwarded@example.net', said: null }, { address: 'other@example.net', said: null }],
      AT
    )
    expect(recipients.map(recipient => [recipient.address, recipient.status])).toEqual([
      [JO, 'sent'],
      [SAM, 'sent'],
      ['forwarded@example.net', 'bounced'],
      ['other@example.net', 'bounced'],
    ])
  })

  it('shortens what the mail server said', () => {
    const { recipients } = applyBounceMessage(initialRecipients([JO]), [{ address: JO, said: `550 ${'x'.repeat(500)}` }])
    expect(recipients[0].info?.length).toBe(300)
  })

  it('changes nothing when the message names nobody', () => {
    const current = initialRecipients([JO])
    expect(applyBounceMessage(current, [])).toEqual({ recipients: current, changed: false })
    expect(applyBounceMessage(current, [{ address: ' ', said: null }]).changed).toBe(false)
  })
})

describe('describeDelivery — one recipient', () => {
  const NOW = SENT + 10 * 1000
  const describe1 = (recipient: Partial<RecipientDelivery>, now = NOW) =>
    describeDelivery(view([{ address: JO, status: 'sent', ...recipient }]), SENT_AT, now)

  it('says nothing about mail Placemaker did not send', () => {
    expect(describeDelivery(null, SENT_AT, NOW)).toBeNull()
    expect(describeDelivery(undefined, SENT_AT, NOW)).toBeNull()
  })

  it('confirms a delivery, with its time', () => {
    expect(describe1({ status: 'delivered', at: AT })).toEqual({
      tone: 'ok',
      label: 'Delivered',
      confirmedAt: AT,
      info: null,
      lines: [],
    })
    expect(describe1({ status: 'delivered' })?.confirmedAt).toBeNull()
  })

  it('waits for the report, then says it never came', () => {
    expect(describe1({})).toMatchObject({ tone: 'waiting', label: 'Sent — waiting for delivery confirmation' })
    expect(describe1({}, SENT + 59 * MINUTE)?.label).toBe('Sent — waiting for delivery confirmation')
    expect(describe1({}, SENT + 61 * MINUTE)).toMatchObject({ tone: 'waiting', label: 'Sent — delivery not confirmed' })
    expect(describeDelivery(view(initialRecipients([JO])), SENT, SENT + 2 * HOUR)?.label).toBe('Sent — delivery not confirmed')
  })

  it('warns about an email that has not clearly arrived', () => {
    expect(describe1({ status: 'delayed' })).toMatchObject({ tone: 'warning', label: 'Delayed — still trying to deliver' })
    expect(describe1({ status: 'unconfirmed', info: '250 auto-reply' })).toMatchObject({
      tone: 'warning',
      label: "Delivery not confirmed — an automatic notice came back from the recipient's mail server",
      info: '250 auto-reply',
    })
    expect(describe1({ status: 'complained', at: AT })).toMatchObject({
      tone: 'warning',
      label: 'Delivered — marked as spam by the recipient',
      confirmedAt: null,
    })
  })

  it('says an email did not get through, and why', () => {
    expect(describe1({ status: 'bounced' })).toMatchObject({
      tone: 'problem',
      label: "Not delivered — the recipient's mail server rejected it",
      info: null,
    })
    expect(describe1({ status: 'bounced', detail: "the recipient's mailbox is full", info: '552 5.2.2 over quota' })).toMatchObject({
      tone: 'problem',
      label: "Not delivered — the recipient's mailbox is full",
      info: '552 5.2.2 over quota',
    })
    expect(describe1({ status: 'failed' })?.label).toBe('Not sent — the email provider could not send it')
    expect(describe1({ status: 'failed', detail: "today's sending limit was reached" })?.label).toBe(
      "Not sent — today's sending limit was reached"
    )
    expect(describe1({ status: 'suppressed' })).toMatchObject({
      tone: 'problem',
      label: 'Not sent — earlier emails to this address bounced or were reported as spam',
    })
  })
})

describe('describeDelivery — several recipients', () => {
  const NOW = SENT + 10 * 1000
  const describe3 = (statuses: Partial<RecipientDelivery>[], now = NOW) =>
    describeDelivery(
      view([JO, SAM, ALEX].map((address, index) => ({ address, status: 'sent' as const, ...statuses[index] }))),
      SENT_AT,
      now
    )

  it('confirms only when every recipient is confirmed', () => {
    expect(
      describe3([
        { status: 'delivered', at: AT },
        { status: 'delivered', at: LATER },
        { status: 'delivered', at: AT },
      ])
    ).toEqual({ tone: 'ok', label: 'Delivered to all 3 recipients', confirmedAt: LATER, info: null, lines: [] })
  })

  it('counts what has arrived while the rest is outstanding', () => {
    const some = describe3([{ status: 'delivered', at: AT }, {}, {}])
    expect(some).toMatchObject({ tone: 'waiting', label: 'Delivered to 1 of 3 recipients', confirmedAt: null })
    expect(some?.lines).toEqual([
      { address: JO, text: 'Delivered', tone: 'ok', info: null },
      { address: SAM, text: 'Waiting for confirmation', tone: 'waiting', info: null },
      { address: ALEX, text: 'Waiting for confirmation', tone: 'waiting', info: null },
    ])
    expect(describe3([{ status: 'delivered' }, {}, {}], SENT + 2 * HOUR)?.lines[1].text).toBe('Not confirmed')
  })

  it('warns when a recipient is delayed or unconfirmed', () => {
    const mixed = describe3([{ status: 'delivered' }, { status: 'delayed' }, { status: 'unconfirmed', info: '250 auto-reply' }])
    expect(mixed).toMatchObject({ tone: 'warning', label: 'Delivered to 1 of 3 recipients' })
    expect(mixed?.lines.map(line => line.text)).toEqual([
      'Delivered',
      'Delayed — still trying',
      'Not confirmed — an automatic notice came back',
    ])
    expect(mixed?.lines[2].info).toBe('250 auto-reply')
    expect(describe3([{ status: 'delayed' }, {}, {}])).toMatchObject({ tone: 'warning', label: 'Delivered to 0 of 3 recipients' })
  })

  it('shows one waiting line while nobody has been heard from', () => {
    expect(describe3([{}, {}, {}])).toEqual({
      tone: 'waiting',
      label: 'Sent — waiting for delivery confirmation',
      confirmedAt: null,
      info: null,
      lines: [],
    })
    expect(describe3([{}, {}, {}], SENT + 2 * HOUR)?.label).toBe('Sent — delivery not confirmed')
  })

  it('puts a failure first and names who it was', () => {
    const one = describe3([
      { status: 'delivered', at: AT },
      { status: 'bounced', detail: "the recipient's mailbox is full", info: '552 over quota' },
      {},
    ])
    expect(one).toMatchObject({ tone: 'problem', label: 'Not delivered to 1 of 3 recipients' })
    expect(one?.lines).toEqual([
      { address: JO, text: 'Delivered', tone: 'ok', info: null },
      { address: SAM, text: "Not delivered — the recipient's mailbox is full", tone: 'problem', info: '552 over quota' },
      { address: ALEX, text: 'Waiting for confirmation', tone: 'waiting', info: null },
    ])

    const all = describe3([{ status: 'failed' }, { status: 'failed' }, { status: 'suppressed' }])
    expect(all).toMatchObject({ tone: 'problem', label: 'Not delivered to any of the 3 recipients' })
    expect(all?.lines[0].text).toBe('Not sent — the email provider could not send it')
  })

  it('says "both" and "either" for two recipients', () => {
    const two = (statuses: RecipientStatus[]) =>
      describeDelivery(view([JO, SAM].map((address, index) => ({ address, status: statuses[index] }))), SENT_AT, NOW)
    expect(two(['delivered', 'delivered'])?.label).toBe('Delivered to both recipients')
    expect(two(['bounced', 'failed'])?.label).toBe('Not delivered to either recipient')
    expect(two(['bounced', 'delivered'])?.label).toBe('Not delivered to 1 of 2 recipients')
  })

  it('reports spam complaints once everything has arrived', () => {
    const complained = describe3([{ status: 'delivered' }, { status: 'complained' }, { status: 'delivered' }])
    expect(complained).toMatchObject({ tone: 'warning', label: 'Delivered — marked as spam by 1 of 3 recipients' })
    expect(complained?.lines[1]).toEqual({ address: SAM, text: 'Delivered — marked as spam', tone: 'warning', info: null })
    expect(describe3([{ status: 'complained' }, {}, {}])).toMatchObject({
      tone: 'warning',
      label: 'Delivered to 1 of 3 recipients',
    })
  })
})

describe('describeDelivery — emails the provider does not report on', () => {
  const NOW = SENT + 10 * 1000

  it('never says delivered', () => {
    for (const status of ['sent', 'queued', 'delivered', 'complained', 'anything']) {
      expect(describeDelivery(untracked(status), SENT_AT, NOW), status).toEqual({
        tone: 'plain',
        label: 'Sent',
        confirmedAt: null,
        info: null,
        lines: [],
      })
    }
    // A recipient list without a provider id is not a confirmation either.
    const loose: DeliveryView = { status: 'delivered', tracked: false, recipients: [{ address: JO, status: 'delivered' }] }
    expect(describeDelivery(loose, SENT_AT, NOW)?.label).toBe('Sent')
  })

  it('says nothing about a message that was never an email', () => {
    expect(describeDelivery(untracked('stored'), SENT_AT, NOW)).toBeNull()
  })

  it('says when an email was not sent', () => {
    expect(describeDelivery(untracked('unsent'), SENT_AT, NOW)).toMatchObject({
      tone: 'problem',
      label: "Not sent — email sending isn't set up",
    })
    expect(describeDelivery(untracked('failed'), SENT_AT, NOW)).toMatchObject({
      tone: 'problem',
      label: 'Not sent — the email failed to send',
    })
    expect(describeDelivery(untracked('bounced'), SENT_AT, NOW)).toMatchObject({ tone: 'problem', label: 'Not delivered' })
  })

  describe('sent from a connected inbox, then bounced', () => {
    const SAID = '550 5.1.1 User unknown'
    const bounced = (recipients: RecipientDelivery[]): DeliveryView => ({ status: 'bounced', tracked: false, recipients })

    it('says why the only recipient did not get it', () => {
      expect(describeDelivery(bounced([{ address: JO, status: 'bounced', at: AT, info: SAID }]), SENT_AT, NOW)).toEqual({
        tone: 'problem',
        label: "Not delivered — the recipient's mail server rejected it",
        confirmedAt: null,
        info: SAID,
        lines: [],
      })
    })

    it('names the recipients it did not reach and says nothing about the others', () => {
      const some = bounced([
        { address: JO, status: 'bounced', info: SAID },
        { address: SAM, status: 'sent' },
        { address: ALEX, status: 'sent' },
      ])
      expect(describeDelivery(some, SENT_AT, NOW)).toEqual({
        tone: 'problem',
        label: 'Not delivered to 1 of 3 recipients',
        confirmedAt: null,
        info: null,
        lines: [{ address: JO, text: "Not delivered — the recipient's mail server rejected it", tone: 'problem', info: SAID }],
      })
    })

    it('says when it reached nobody', () => {
      const both = bounced([
        { address: JO, status: 'bounced' },
        { address: SAM, status: 'bounced' },
      ])
      expect(describeDelivery(both, SENT_AT, NOW)?.label).toBe('Not delivered to either recipient')
      const all = bounced([
        { address: JO, status: 'bounced' },
        { address: SAM, status: 'bounced' },
        { address: ALEX, status: 'bounced' },
      ])
      expect(describeDelivery(all, SENT_AT, NOW)?.label).toBe('Not delivered to any of the 3 recipients')
    })

    it('stays plain "Sent" until something comes back, however long that is', () => {
      const waiting: DeliveryView = { status: 'sent', tracked: false, recipients: [] }
      expect(describeDelivery(waiting, SENT_AT, SENT + 30 * DAY)).toMatchObject({ tone: 'plain', label: 'Sent' })
    })
  })
})

describe('deliveryPollInterval', () => {
  const entry = (recipients: RecipientDelivery[], createdAt = SENT_AT) => ({ createdAt, delivery: view(recipients) })
  const waiting = entry(initialRecipients([JO]))

  it('reads again quickly just after a send, then eases off', () => {
    expect(deliveryPollInterval([waiting], SENT + 5000)).toBe(3000)
    expect(deliveryPollInterval([waiting], SENT + 5 * MINUTE)).toBe(15000)
    expect(deliveryPollInterval([waiting], SENT + 30 * MINUTE)).toBe(60000)
    expect(deliveryPollInterval([waiting], SENT + 2 * HOUR)).toBe(false)
  })

  it('keeps an eye on a delayed email for as long as the provider retries', () => {
    const delayed = entry([{ address: JO, status: 'delayed' }])
    expect(deliveryPollInterval([delayed], SENT + 5000)).toBe(60000)
    expect(deliveryPollInterval([delayed], SENT + 14 * HOUR)).toBe(60000)
    expect(deliveryPollInterval([delayed], SENT + 16 * HOUR)).toBe(false)
  })

  it('waits on an unconfirmed email as it does on a sent one', () => {
    expect(deliveryPollInterval([entry([{ address: JO, status: 'unconfirmed' }])], SENT + 5000)).toBe(3000)
  })

  it('stops when nothing is outstanding', () => {
    const settled = (['delivered', 'complained', 'bounced', 'failed', 'suppressed'] as const).map(status =>
      entry([{ address: JO, status }])
    )
    expect(deliveryPollInterval(settled, SENT + 5000)).toBe(false)
    expect(deliveryPollInterval([], SENT)).toBe(false)
    expect(deliveryPollInterval([{ createdAt: SENT_AT, delivery: null }, { createdAt: SENT_AT }], SENT + 5000)).toBe(false)
    expect(deliveryPollInterval([{ createdAt: SENT_AT, delivery: untracked('sent') }], SENT + 5000)).toBe(false)
  })

  it('goes by the email that needs reading soonest', () => {
    const old = entry(initialRecipients([JO]), '2026-12-05T09:40:00.000Z')
    const fresh = entry([{ address: JO, status: 'delivered' }, { address: SAM, status: 'sent' }], '2026-12-05T10:00:20.000Z')
    expect(deliveryPollInterval([old], SENT + 30 * 1000)).toBe(60000)
    expect(deliveryPollInterval([old, fresh], SENT + 30 * 1000)).toBe(3000)
  })
})
