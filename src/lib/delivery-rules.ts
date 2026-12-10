// Pure rules for the delivery sign on emails sent from Placemaker (see
// delivery-tracking.ts): what a report from the email provider means, how it
// moves each recipient's status, and what the Enquiries tab says about it.
//
// An email is "Delivered" only once the provider has reported, for every
// recipient, that the recipient's mail server accepted it — never because the
// send call succeeded. Reports arrive more than once and out of order, so a
// recipient's status only ever moves up RANK and a failure sticks.
//
// An email sent from a connected project inbox (mailbox-send.ts) goes through
// that mailbox's own mail server, which sends no such reports: it says "Sent"
// and never "Delivered". The one thing that is heard about it is a bounce
// message arriving in the inbox (mailbox-sync.ts), which marks the recipients
// it names as not delivered.
//
// The Enquiries tab imports this module: keep it free of server-only imports.

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/** Tag on every email sent from the Enquiries tab, so its reports can be told from other mail's. */
export const ENQUIRY_EMAIL_TAG = { name: 'category', value: 'enquiry' }

/** Where one recipient's copy of an email has got to. */
export type RecipientStatus =
  | 'sent' // accepted by the provider, nothing heard since
  | 'delayed' // the recipient's mail server is refusing it for now; the provider keeps trying
  | 'unconfirmed' // an automatic notice came back and no delivery was reported
  | 'delivered' // the recipient's mail server accepted it
  | 'complained' // delivered, then marked as spam by the recipient
  | 'bounced' // the recipient's mail server rejected it
  | 'failed' // the provider could not send it
  | 'suppressed' // the provider refused to send to this address

export interface RecipientDelivery {
  address: string
  status: RecipientStatus
  /** When the provider reported this status (ISO time). */
  at?: string
  /** Why it did not get through, in plain words. */
  detail?: string
  /** What the recipient's mail server or the provider said, as given. */
  info?: string
}

/** One report from the provider about an email: a webhook event, or a direct lookup. */
export interface DeliveryReport {
  /** The provider's id for the email. */
  providerId: string
  status: Exclude<RecipientStatus, 'sent' | 'unconfirmed'>
  /** The recipients the report is about; empty when the provider did not say. */
  recipients: string[]
  at?: string
  detail?: string
  info?: string
  /**
   * A bounce that may be nothing more than an automatic reply. The provider
   * files an out-of-office message under the same heading as a mail server
   * that gave up for now, so this never overrides a delivery (see `advance`).
   */
  soft?: boolean
}

/** What the Enquiries tab is given for an email sent from Placemaker. */
export interface DeliveryView {
  /** The message's `deliveryStatus`. */
  status: string
  /**
   * Whether the provider reports back on this email. Emails sent before
   * delivery tracking, and emails sent from a connected inbox, are not.
   */
  tracked: boolean
  recipients: RecipientDelivery[]
}

const RANK: Record<RecipientStatus, number> = {
  sent: 0,
  delayed: 1,
  unconfirmed: 2,
  delivered: 3,
  complained: 4,
  bounced: 5,
  failed: 5,
  suppressed: 5,
}

const FAILURES: RecipientStatus[] = ['bounced', 'failed', 'suppressed']

/**
 * Message statuses that mean an email did not get through. 'unsent' is an
 * email that was never handed to the provider (sending isn't set up).
 */
export const UNDELIVERED_STATUSES = ['bounced', 'failed', 'suppressed', 'unsent']

export function isUndeliveredStatus(status: string): boolean {
  return UNDELIVERED_STATUSES.indexOf(status) !== -1
}

function isFailure(status: RecipientStatus): boolean {
  return FAILURES.indexOf(status) !== -1
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

// The keys looked up below come from outside (a stored row, the provider), so
// a name every object inherits ('constructor') must not count as a match.
function has(map: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, key)
}

/** "Jo Bloggs <Jo@Example.com>" → "jo@example.com". */
function normaliseAddress(value: string): string {
  const angled = /<([^<>]+)>\s*$/.exec(value)
  return (angled ? angled[1] : value).trim().toLowerCase()
}

function addressList(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : [value]
  const addresses: string[] = []
  for (const item of raw) {
    const address = typeof item === 'string' ? normaliseAddress(item) : ''
    if (address && addresses.indexOf(address) === -1) addresses.push(address)
  }
  return addresses
}

/** The recipient list stored when an email is sent: To, CC, BCC in that order, all waiting. */
export function initialRecipients(addresses: string[]): RecipientDelivery[] {
  return addressList(addresses).map(address => ({ address, status: 'sent' as const }))
}

/** Reads a stored recipient list back, dropping anything that isn't one. */
export function parseRecipients(value: unknown): RecipientDelivery[] | null {
  if (!Array.isArray(value)) return null
  const recipients: RecipientDelivery[] = []
  for (const item of value) {
    if (!isRecord(item) || typeof item.address !== 'string' || typeof item.status !== 'string') continue
    if (!has(RANK, item.status)) continue
    recipients.push({
      address: item.address,
      status: item.status as RecipientStatus,
      ...(typeof item.at === 'string' ? { at: item.at } : {}),
      ...(typeof item.detail === 'string' ? { detail: item.detail } : {}),
      ...(typeof item.info === 'string' ? { info: item.info } : {}),
    })
  }
  return recipients
}

function isoTime(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const time = Date.parse(value)
  return isNaN(time) ? undefined : new Date(time).toISOString()
}

const INFO_LIMIT = 300

function clip(value: string): string {
  const single = value.replace(/\s+/g, ' ').trim()
  return single.length > INFO_LIMIT ? `${single.slice(0, INFO_LIMIT - 1)}…` : single
}

const BLOCKED_ADDRESS = 'earlier emails to this address bounced or were reported as spam'

// Bounce sub-types the provider names, in plain words. 'general' and 'noemail'
// say nothing more than "it bounced" (NoEmail means the address could not be
// read from the bounce message, not that it doesn't exist), so they take the
// default wording.
const BOUNCE_REASONS: Record<string, string | undefined> = {
  general: undefined,
  noemail: undefined,
  mailboxfull: "the recipient's mailbox is full",
  messagetoolarge: 'the email was too large',
  contentrejected: "the recipient's mail server rejected the content",
  attachmentrejected: "the recipient's mail server rejected an attachment",
  suppressed: BLOCKED_ADDRESS,
  onaccountsuppressionlist: BLOCKED_ADDRESS,
}

const FAILURE_REASONS: Record<string, string | undefined> = {
  reached_daily_quota: "today's sending limit was reached",
  reached_monthly_quota: "this month's sending limit was reached",
}

/**
 * Reads a bounce. The type and sub-type are open strings (the provider's own
 * pages disagree on the names), so anything unrecognised counts as a real
 * bounce. Only a bounce that says no more than "transient" or "undetermined"
 * is soft: that is how an automatic reply is filed.
 */
function readBounce(bounce: unknown): Pick<DeliveryReport, 'soft' | 'detail' | 'info'> {
  const fields = isRecord(bounce) ? bounce : {}
  const type = text(fields.type).toLowerCase()
  const subType = text(fields.subType).toLowerCase()
  const codes = Array.isArray(fields.diagnosticCode) ? fields.diagnosticCode : [fields.diagnosticCode]
  const said = text(codes[0])

  const passing = type === 'transient' || type === 'temporary'
  if (type === 'undetermined' || (passing && (subType === 'general' || subType === ''))) {
    return { soft: true, ...(said ? { info: clip(said) } : {}) }
  }

  const named = has(BOUNCE_REASONS, subType)
  const detail = named ? BOUNCE_REASONS[subType] : undefined
  const info = said || (named ? '' : text(fields.message))
  return { ...(detail ? { detail } : {}), ...(info ? { info: clip(info) } : {}) }
}

function readFailure(failed: unknown): Pick<DeliveryReport, 'detail' | 'info'> {
  const reason = isRecord(failed) ? text(failed.reason) : ''
  const detail = has(FAILURE_REASONS, reason) ? FAILURE_REASONS[reason] : undefined
  if (detail) return { detail }
  return reason ? { info: clip(reason.replace(/_/g, ' ')) } : {}
}

/**
 * Turns a provider webhook event into a delivery report, or null for an event
 * that isn't one ('email.sent' only repeats what the send call already said).
 */
export function deliveryReportFromEvent(event: unknown): DeliveryReport | null {
  if (!isRecord(event) || !isRecord(event.data)) return null
  const data = event.data
  const providerId = text(data.email_id)
  if (!providerId) return null

  const at = isoTime(event.created_at)
  const base = { providerId, recipients: addressList(data.to), ...(at ? { at } : {}) }

  switch (event.type) {
    case 'email.delivered':
      return { ...base, status: 'delivered' }
    case 'email.delivery_delayed':
      return { ...base, status: 'delayed' }
    case 'email.complained':
      return { ...base, status: 'complained' }
    case 'email.bounced':
      return { ...base, status: 'bounced', ...readBounce(data.bounce) }
    case 'email.failed':
      return { ...base, status: 'failed', ...readFailure(data.failed) }
    case 'email.suppressed':
      return { ...base, status: 'suppressed', detail: BLOCKED_ADDRESS }
    default:
      return null
  }
}

/**
 * What a direct lookup of an email says ('last_event'). A lookup names no
 * recipient, gives no time and no bounce type — so a bounce found this way is
 * soft, and null means there is nothing new to record.
 */
export function statusFromLastEvent(lastEvent: unknown): Pick<DeliveryReport, 'status' | 'soft'> | null {
  switch (lastEvent) {
    case 'delivered':
    case 'opened':
    case 'clicked':
      return { status: 'delivered' }
    case 'delivery_delayed':
      return { status: 'delayed' }
    case 'bounced':
      return { status: 'bounced', soft: true }
    case 'complained':
      return { status: 'complained' }
    case 'failed':
      return { status: 'failed' }
    case 'suppressed':
      return { status: 'suppressed' }
    default:
      return null
  }
}

/** Whether a webhook event is about an email sent from the Enquiries tab (webhooks carry tags as an object, lookups as a list). */
export function isEnquiryEmail(event: unknown): boolean {
  if (!isRecord(event) || !isRecord(event.data)) return false
  const tags = event.data.tags
  if (isRecord(tags)) return tags[ENQUIRY_EMAIL_TAG.name] === ENQUIRY_EMAIL_TAG.value
  if (!Array.isArray(tags)) return false
  return tags.some(tag => isRecord(tag) && tag.name === ENQUIRY_EMAIL_TAG.name && tag.value === ENQUIRY_EMAIL_TAG.value)
}

const FRESH_EVENT_MS = 2 * MINUTE_MS

/** Whether a webhook event was issued in the last couple of minutes. */
export function isRecentEvent(event: unknown, now = Date.now()): boolean {
  const at = isRecord(event) ? isoTime(event.created_at) : undefined
  return at !== undefined && Math.abs(now - Date.parse(at)) <= FRESH_EVENT_MS
}

const GAVE_UP = 'it could not be delivered after repeated attempts'

/**
 * One recipient's status after a report. Returns the same entry when the
 * report changes nothing, so a repeated or late report is a no-op.
 */
function advance(entry: RecipientDelivery, report: DeliveryReport): RecipientDelivery {
  let status: RecipientStatus = report.status
  let detail = report.detail
  if (report.soft) {
    // An automatic notice. After a delivery it changes nothing (an
    // out-of-office reply); after a delay it is the provider giving up; with
    // nothing heard yet it leaves the delivery unconfirmed, which a delivery
    // report can still settle.
    if (entry.status === 'delayed') detail = detail ?? GAVE_UP
    else if (entry.status === 'sent' || entry.status === 'unconfirmed') status = 'unconfirmed'
    else return entry
  }

  if (status === entry.status) {
    const at = entry.at ?? report.at
    const filledDetail = entry.detail ?? detail
    const info = entry.info ?? report.info
    if (at === entry.at && filledDetail === entry.detail && info === entry.info) return entry
    return {
      ...entry,
      ...(at ? { at } : {}),
      ...(filledDetail ? { detail: filledDetail } : {}),
      ...(info ? { info } : {}),
    }
  }
  if (RANK[status] <= RANK[entry.status]) return entry

  return {
    address: entry.address,
    status,
    ...(report.at ? { at: report.at } : {}),
    ...(detail ? { detail } : {}),
    ...(report.info ? { info: report.info } : {}),
  }
}

/**
 * Applies a report to an email's recipient list. An email with one recipient
 * takes every report. With several, a report moves only the recipients it
 * names — except a failure that names nobody, which counts against everyone,
 * and a real failure for an address that isn't on the list, which is added so
 * the email can never read as delivered.
 */
export function applyReport(
  current: RecipientDelivery[],
  report: DeliveryReport
): { recipients: RecipientDelivery[]; changed: boolean } {
  const named = addressList(report.recipients)
  const failure = isFailure(report.status)
  let changed = false

  const recipients = current.map(entry => {
    const applies =
      current.length === 1 || (named.length === 0 ? failure : named.indexOf(entry.address) !== -1)
    if (!applies) return entry
    const advanced = advance(entry, report)
    if (advanced !== entry) changed = true
    return advanced
  })

  if (current.length !== 1 && failure && !report.soft) {
    for (const address of named) {
      if (current.some(entry => entry.address === address)) continue
      recipients.push(advance({ address, status: 'sent' }, report))
      changed = true
    }
  }

  return { recipients, changed }
}

/**
 * Applies a bounce message that arrived in a connected inbox to the email it
 * is about. Each address it names as failed is marked not delivered; an
 * address that isn't on the list stands for the only recipient when there is
 * just one (a forwarding address bounces under another name), and is added
 * otherwise. Reading the same message again changes nothing.
 */
export function applyBounceMessage(
  current: RecipientDelivery[],
  failed: { address: string; said: string | null }[],
  at?: string
): { recipients: RecipientDelivery[]; changed: boolean } {
  const recipients = current.slice()
  let changed = false
  for (const failure of failed) {
    const address = normaliseAddress(failure.address)
    if (!address) continue
    let index = recipients.findIndex(entry => entry.address === address)
    if (index === -1 && recipients.length === 1 && current.length === 1) index = 0
    if (index !== -1 && isFailure(recipients[index].status)) continue
    const info = failure.said ? clip(failure.said) : ''
    const bounced: RecipientDelivery = {
      address: index === -1 ? address : recipients[index].address,
      status: 'bounced',
      ...(at ? { at } : {}),
      ...(info ? { info } : {}),
    }
    if (index === -1) recipients.push(bounced)
    else recipients[index] = bounced
    changed = true
  }
  return { recipients, changed }
}

const OVERALL_ORDER: RecipientStatus[] =['bounced', 'failed', 'suppressed', 'delayed', 'unconfirmed', 'sent', 'complained']

/**
 * The status of the email as a whole: the worst news first, then whatever is
 * still outstanding — 'delivered' only when every recipient is.
 */
export function overallStatus(recipients: RecipientDelivery[]): RecipientStatus {
  for (const status of OVERALL_ORDER) {
    if (recipients.some(recipient => recipient.status === status)) return status
  }
  return recipients.length ? 'delivered' : 'sent'
}

const FIRST_CHECK_MS = 5000
const SHORTEST_GAP_MS = 10 * 1000
const LONGEST_GAP_MS = 6 * HOUR_MS
// The provider keeps an email's record for 30 days.
const LOOKUP_WINDOW_MS = 29 * DAY_MS

/**
 * Whether an email still waiting for its report is due a direct lookup. The
 * gap between lookups grows with the email's age (a quarter of it, between
 * ten seconds and six hours): a report nearly always lands within seconds.
 */
export function checkDue(sentAt: number, checkedAt: number | null, now = Date.now()): boolean {
  const age = now - sentAt
  if (age < FIRST_CHECK_MS || age > LOOKUP_WINDOW_MS) return false
  if (checkedAt === null) return true
  const gap = Math.min(Math.max(age / 4, SHORTEST_GAP_MS), LONGEST_GAP_MS)
  return now - checkedAt >= gap
}

/**
 * The delivery view of a thread message: null for anything Placemaker did not
 * send itself (inbound mail, and copies logged from a mailbox or a CC, which
 * carry an externalId).
 */
export function deliveryForEntry(message: {
  direction: string
  externalId?: string | null
  deliveryStatus: string
  providerId?: string | null
  deliveryRecipients?: unknown
  sentFrom?: string | null
}): DeliveryView | null {
  if (message.direction !== 'outbound' || message.externalId) return null
  const recipients = parseRecipients(message.deliveryRecipients) ?? []
  return {
    status: message.deliveryStatus,
    // An email sent from a connected inbox keeps that mail server's id in
    // providerId, but nothing reports on it: its recipient list is only
    // written when one of them is refused or bounces.
    tracked: !!message.providerId && !message.sentFrom && recipients.length > 0,
    recipients,
  }
}

export type DeliveryTone = 'ok' | 'waiting' | 'warning' | 'problem' | 'plain'

export interface DeliveryLine {
  address: string
  text: string
  tone: DeliveryTone
  info: string | null
}

/** The sign shown under an email sent from Placemaker. */
export interface DeliverySign {
  tone: DeliveryTone
  label: string
  /** When the last recipient's mail server accepted the email (tone 'ok' only). */
  confirmedAt: string | null
  /** What the mail server said about an email that did not reach its one recipient. */
  info: string | null
  /** One line per recipient, when they are not all in the same state. */
  lines: DeliveryLine[]
}

const DEFAULT_DETAIL = {
  bounced: "the recipient's mail server rejected it",
  failed: 'the email provider could not send it',
  suppressed: BLOCKED_ADDRESS,
}

const WAITING = 'Sent — waiting for delivery confirmation'
const NOT_CONFIRMED = 'Sent — delivery not confirmed'

function sign(tone: DeliveryTone, label: string, extra: Partial<DeliverySign> = {}): DeliverySign {
  return { tone, label, confirmedAt: null, info: null, lines: [], ...extra }
}

/** What to say about one recipient: `text` beside their address, `label` when they are the only one. */
function recipientState(
  recipient: RecipientDelivery,
  overdue: boolean
): { tone: DeliveryTone; text: string; label: string } {
  switch (recipient.status) {
    case 'delivered':
      return { tone: 'ok', text: 'Delivered', label: 'Delivered' }
    case 'sent':
      return overdue
        ? { tone: 'waiting', text: 'Not confirmed', label: NOT_CONFIRMED }
        : { tone: 'waiting', text: 'Waiting for confirmation', label: WAITING }
    case 'delayed':
      return { tone: 'warning', text: 'Delayed — still trying', label: 'Delayed — still trying to deliver' }
    case 'unconfirmed':
      return {
        tone: 'warning',
        text: 'Not confirmed — an automatic notice came back',
        label: "Delivery not confirmed — an automatic notice came back from the recipient's mail server",
      }
    case 'complained':
      return {
        tone: 'warning',
        text: 'Delivered — marked as spam',
        label: 'Delivered — marked as spam by the recipient',
      }
    case 'bounced': {
      const said = `Not delivered — ${recipient.detail ?? DEFAULT_DETAIL.bounced}`
      return { tone: 'problem', text: said, label: said }
    }
    default: {
      const said = `Not sent — ${recipient.detail ?? DEFAULT_DETAIL[recipient.status]}`
      return { tone: 'problem', text: said, label: said }
    }
  }
}

/** The mail server's own words, shown only beside an email that did not clearly get through. */
function saidFor(recipient: RecipientDelivery, tone: DeliveryTone): string | null {
  return tone === 'problem' || tone === 'warning' ? recipient.info ?? null : null
}

function notDeliveredTo(failed: number, total: number): string {
  if (failed < total) return `Not delivered to ${failed} of ${total} recipients`
  return total === 2 ? 'Not delivered to either recipient' : `Not delivered to any of the ${total} recipients`
}

/**
 * An email the provider does not report on: never "Delivered", whatever its
 * stored status. The recipient list is only there for an email sent from a
 * connected inbox that was refused or bounced, and names who it did not reach;
 * nothing is known about the others, so they get no line.
 */
function describeUntracked(status: string, recipients: RecipientDelivery[]): DeliverySign | null {
  // 'stored' is a message that was never an email attempt (seeded and demo threads).
  if (status === 'stored') return null
  if (status === 'unsent') return sign('problem', "Not sent — email sending isn't set up")
  if (status === 'failed') return sign('problem', 'Not sent — the email failed to send')
  if (!isUndeliveredStatus(status)) return sign('plain', 'Sent')

  const failed = recipients.filter(recipient => isFailure(recipient.status))
  if (failed.length === 0) return sign('problem', 'Not delivered')
  if (recipients.length === 1) {
    const state = recipientState(failed[0], false)
    return sign('problem', state.label, { info: failed[0].info ?? null })
  }
  const lines = failed.map(recipient => ({
    address: recipient.address,
    text: recipientState(recipient, false).text,
    tone: 'problem' as const,
    info: recipient.info ?? null,
  }))
  return sign('problem', notDeliveredTo(failed.length, recipients.length), { lines })
}

/**
 * The sign for an email sent from Placemaker, or null when there is nothing to
 * say. `sentAt` and `now` are both the server's clock: after an hour with no
 * report, "waiting" becomes "not confirmed".
 */
export function describeDelivery(
  view: DeliveryView | null | undefined,
  sentAt: string | number,
  now: number
): DeliverySign | null {
  if (!view) return null
  if (!view.tracked) return describeUntracked(view.status, view.recipients)

  const recipients = view.recipients
  const sent = typeof sentAt === 'number' ? sentAt : Date.parse(sentAt)
  const overdue = now - sent > HOUR_MS

  if (recipients.length === 1) {
    const only = recipients[0]
    const state = recipientState(only, overdue)
    return sign(state.tone, state.label, {
      confirmedAt: only.status === 'delivered' ? only.at ?? null : null,
      info: saidFor(only, state.tone),
    })
  }

  const total = recipients.length
  const count = (statuses: RecipientStatus[]) =>
    recipients.filter(recipient => statuses.indexOf(recipient.status) !== -1).length
  const failed = count(FAILURES)
  const complained = count(['complained'])
  const delivered = count(['delivered']) + complained
  const unsettled = count(['delayed', 'unconfirmed'])
  const lines = recipients.map(recipient => {
    const state = recipientState(recipient, overdue)
    return { address: recipient.address, text: state.text, tone: state.tone, info: saidFor(recipient, state.tone) }
  })

  if (failed > 0) return sign('problem', notDeliveredTo(failed, total), { lines })
  if (delivered === total) {
    if (complained > 0) {
      return sign('warning', `Delivered — marked as spam by ${complained} of ${total} recipients`, { lines })
    }
    const times = recipients.map(recipient => recipient.at ?? '').sort()
    const label = total === 2 ? 'Delivered to both recipients' : `Delivered to all ${total} recipients`
    return sign('ok', label, { confirmedAt: times[times.length - 1] || null })
  }
  if (delivered === 0 && unsettled === 0) return sign('waiting', overdue ? NOT_CONFIRMED : WAITING)
  return sign(unsettled > 0 || complained > 0 ? 'warning' : 'waiting', `Delivered to ${delivered} of ${total} recipients`, {
    lines,
  })
}

/**
 * How soon the open thread should be read again, in milliseconds, or false
 * when no email in it is waiting on a report: every few seconds just after a
 * send, slowing to once a minute, and stopping after an hour (15 hours for a
 * delayed email — the provider retries for 14).
 */
export function deliveryPollInterval(
  entries: { createdAt: string; delivery?: DeliveryView | null }[],
  now: number
): number | false {
  let interval: number | false = false
  for (const entry of entries) {
    if (!entry.delivery || !entry.delivery.tracked) continue
    const age = now - Date.parse(entry.createdAt)
    for (const recipient of entry.delivery.recipients) {
      const wait = pollWait(recipient.status, age)
      if (wait !== false && (interval === false || wait < interval)) interval = wait
    }
  }
  return interval
}

function pollWait(status: RecipientStatus, age: number): number | false {
  if (status === 'delayed') return age < 15 * HOUR_MS ? MINUTE_MS : false
  if (status !== 'sent' && status !== 'unconfirmed') return false
  if (age < MINUTE_MS) return 3000
  if (age < 10 * MINUTE_MS) return 15 * 1000
  return age < HOUR_MS ? MINUTE_MS : false
}
