import { lookup } from 'dns/promises'
import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'
import { Prisma } from '@prisma/client'
import { prisma } from './db'
import { getSenderDomain, inboundEmailEnabled } from './email-identity'
import { htmlToText, normaliseMessageId, referencedMessageIds, type Mailbox } from './inbound-email'
import {
  CURSOR_VERSION, IMAP_PORT, MAILBOX_EXTERNAL_ID_PREFIX, MAILBOX_HISTORY_DAYS, SYNC_CLAIM_TTL_MS, attachmentsFromStructure,
  describeMailboxError, emailDate,
  findSentFolder, isMailboxScope, isPrivateAddress, isValidMailHost, parseHeaderBlock, planMailboxEmail, readCursors,
  scopeForEmail, toSequenceSet,
  type MailboxCursors, type MailboxEmailMeta, type MailboxEmailPlan, type MailboxScope,
} from './mailbox-rules'
import { projectTeamEmails, storedMessageIds } from './project-team'
import { openSecret } from './secret-box'
import { logEmailEvent, messageEvent } from './stakeholder-email-log'

// Connected mailboxes: Placemaker signs in to a team mailbox over IMAP and
// reads its Inbox and Sent folders, so the team's correspondence is logged
// without anyone CC'ing the project address. Each email becomes exactly what
// a CC'd email becomes — a message in a 'copied' enquiry thread (threaded by
// In-Reply-To/References) and an engagement entry for every stakeholder on
// it. The mailbox is only ever read: nothing is moved, flagged or deleted.
//
// A sync resumes from a per-folder UID cursor. The first one looks back a
// year instead (a mailbox that keeps every email does so only for the last
// few months of it — scopeForEmail); adding a stakeholder later searches the
// mailbox for their address (backfillAddressFromMailboxes), so history with
// them appears even though it predates them being in the register.

const BODY_LIMIT = 20000
const SUBJECT_LIMIT = 300
/** Bytes of each email read: the text comes first, attachments (not kept) after. */
const SOURCE_LIMIT = 512 * 1024
/** Emails examined per folder per round — headers only, so this is cheap. */
const SCAN_CAP = 500
const ADDRESS_HISTORY_CAP = 300
const DAY_MS = 24 * 60 * 60 * 1000

const META_HEADERS = [
  'references', 'in-reply-to', 'auto-submitted', 'precedence', 'list-unsubscribe', 'x-autoreply', 'x-autorespond',
]

export interface MailboxConnection {
  host: string
  port: number
  username: string
  password: string
}

/** A problem with the mailbox's settings, worded for the admin who entered them. */
export class MailboxConfigError extends Error {}

// Local testing against a throwaway IMAP server (self-signed certificate on
// localhost). Never honoured in production.
const devInsecure = () => process.env.NODE_ENV !== 'production' && process.env.MAILBOX_DEV_INSECURE === '1'

/**
 * The address to connect to for a mail host. The name is resolved once and
 * the connection made to that address, so a DNS answer can't change between
 * the check and the connection.
 */
async function resolveMailHost(host: string, port: number): Promise<string> {
  if (devInsecure()) return host
  if (port !== IMAP_PORT) throw new MailboxConfigError(`Only secure IMAP on port ${IMAP_PORT} is supported.`)
  if (!isValidMailHost(host)) throw new MailboxConfigError('Enter the mail server name, e.g. imap.hostinger.com.')
  const addresses = await lookup(host, { all: true }).catch(() => [])
  if (addresses.length === 0) throw new MailboxConfigError("The mail server couldn't be found. Check the server name.")
  if (addresses.some(a => isPrivateAddress(a.address))) {
    throw new MailboxConfigError("That mail server can't be used.")
  }
  return (addresses.find(a => a.family === 4) ?? addresses[0]).address
}

async function openMailbox(conn: MailboxConnection): Promise<ImapFlow> {
  const address = await resolveMailHost(conn.host, conn.port)
  const client = new ImapFlow({
    host: address,
    port: conn.port,
    secure: true,
    auth: { user: conn.username, pass: conn.password },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
    ...(devInsecure() ? { tls: { rejectUnauthorized: false } } : { servername: conn.host }),
  })
  // Connection errors also reject the command in flight, which is where they're handled.
  client.on('error', () => {})
  await client.connect()
  return client
}

async function closeMailbox(client: ImapFlow | null) {
  if (!client) return
  try {
    await client.logout()
  } catch {
    client.close()
  }
}

function errorMessage(err: unknown): string {
  return err instanceof MailboxConfigError ? err.message : describeMailboxError(err)
}

/** Sign in and look for the folders, without reading any mail. */
export async function testMailboxConnection(
  conn: MailboxConnection
): Promise<{ ok: true } | { ok: false; error: string }> {
  let client: ImapFlow | null = null
  try {
    client = await openMailbox(conn)
    await client.list()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: errorMessage(err) }
  } finally {
    await closeMailbox(client)
  }
}

interface Candidate {
  folder: string
  uid: number
  externalId: string
  date: Date
  /** When it reached the mailbox, by the server's clock. */
  received: Date
  subject: string
  messageId: string | null
  refs: string[]
  meta: MailboxEmailMeta
  attachments: Array<{ name: string; size: number | null; mime: string | null }>
}

type Selected = Candidate & { plan: Extract<MailboxEmailPlan, { skip?: undefined }> }

interface SyncContext {
  client: ImapFlow
  mailbox: { id: string; projectId: string; email: string; scope: MailboxScope }
  team: Set<string>
  stakeholders: Set<string>
  domain: string
  platformDelivers: boolean
  deadline: number
  /** Engagement entries created by this run, awaiting their AI summary. */
  pending: string[]
  ingested: number
}

const toMailboxes = (list: Array<{ name?: string; address?: string }> | undefined): Mailbox[] =>
  (list ?? [])
    .filter(a => a.address?.includes('@'))
    .map(a => ({ name: a.name?.trim() || null, email: a.address!.trim().toLowerCase() }))

function asDate(value: Date | string | undefined): Date | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Headers of the given messages in the open folder — no bodies are read. */
async function readEnvelopes(
  ctx: SyncContext,
  folder: string,
  sent: boolean,
  uidValidity: string,
  uids: number[]
): Promise<Candidate[]> {
  if (uids.length === 0) return []
  const wanted = new Set(uids)
  const rows = await ctx.client.fetchAll(
    toSequenceSet(uids),
    { uid: true, envelope: true, internalDate: true, bodyStructure: true, headers: META_HEADERS },
    { uid: true }
  )
  const now = Date.now()
  return rows
    .filter(row => wanted.has(row.uid) && row.envelope)
    .map(row => {
      const envelope = row.envelope!
      const headers = parseHeaderBlock(row.headers)
      const received = asDate(row.internalDate)
      const date = emailDate(asDate(envelope.date), received, now)
      return {
        folder,
        uid: row.uid,
        externalId: `${MAILBOX_EXTERNAL_ID_PREFIX}${ctx.mailbox.id}:${folder}:${uidValidity}:${row.uid}`,
        date,
        received: received ?? date,
        subject: (envelope.subject?.trim() || '(no subject)').slice(0, SUBJECT_LIMIT),
        messageId: normaliseMessageId(envelope.messageId),
        refs: referencedMessageIds({
          'in-reply-to': headers['in-reply-to'] ?? envelope.inReplyTo ?? '',
          references: headers['references'] ?? '',
        }),
        meta: {
          from: toMailboxes(envelope.from)[0] ?? null,
          to: toMailboxes(envelope.to),
          cc: toMailboxes(envelope.cc),
          bcc: toMailboxes(envelope.bcc),
          headers,
          sent,
        },
        attachments: attachmentsFromStructure(row.bodyStructure),
      }
    })
}

/**
 * The emails worth storing, oldest first: not held already (by mailbox
 * position or by Message-ID — the same email can sit in two folders, two
 * mailboxes, or have reached us through the project address), and wanted by
 * the mailbox's scope. Decided in date order so a reply can see that the
 * email it answers is being kept.
 */
async function selectCandidates(ctx: SyncContext, candidates: Candidate[]): Promise<Selected[]> {
  if (candidates.length === 0) return []
  const held = new Set(
    (
      await prisma.enquiryMessage.findMany({
        where: { externalId: { in: candidates.map(c => c.externalId) } },
        select: { externalId: true },
      })
    ).map(m => m.externalId)
  )
  const fresh = candidates.filter(c => !held.has(c.externalId)).sort((a, b) => a.date.getTime() - b.date.getTime())
  const known = await storedMessageIds(
    ctx.mailbox.projectId,
    fresh.flatMap(c => [...(c.messageId ? [c.messageId] : []), ...c.refs])
  )

  const selected: Selected[] = []
  for (const candidate of fresh) {
    if (candidate.messageId && known.has(candidate.messageId)) continue
    const plan = planMailboxEmail({
      meta: candidate.meta,
      team: ctx.team,
      domain: ctx.domain,
      platformDelivers: ctx.platformDelivers,
      scope: scopeForEmail(ctx.mailbox.scope, candidate.received),
      stakeholders: ctx.stakeholders,
      threaded: candidate.refs.some(id => known.has(id)),
      self: ctx.mailbox.email,
    })
    if (plan.skip) continue
    selected.push({ ...candidate, plan })
    if (candidate.messageId) known.add(candidate.messageId)
  }
  return selected
}

async function findThread(projectId: string, refs: string[]) {
  if (refs.length === 0) return null
  const [repliedMessage, repliedEnquiry] = await Promise.all([
    prisma.enquiryMessage.findFirst({
      where: { messageId: { in: refs }, enquiry: { projectId } },
      orderBy: { createdAt: 'desc' },
      select: { enquiryId: true },
    }),
    prisma.enquiry.findFirst({ where: { messageId: { in: refs }, projectId }, select: { id: true } }),
  ])
  const id = repliedMessage?.enquiryId ?? repliedEnquiry?.id
  if (!id) return null
  return prisma.enquiry.findUnique({
    where: { id },
    select: { id: true, subject: true, submitterEmail: true, status: true },
  })
}

/**
 * Store one email: appended to the thread it replies to, or as the first
 * message of a new 'copied' thread. Dated when it was sent, read, and with
 * no admin alert — it has already been dealt with in the team's own mailbox.
 */
async function storeEmail(ctx: SyncContext, email: Selected, body: string): Promise<void> {
  const { plan } = email
  const projectId = ctx.mailbox.projectId
  const data = {
    direction: plan.direction,
    body,
    authorName: plan.sender.name,
    authorEmail: plan.sender.email,
    deliveryStatus: 'delivered',
    attachments: email.attachments.length ? email.attachments : undefined,
    externalId: email.externalId,
    messageId: email.messageId,
    to: plan.to.map(r => r.email),
    cc: plan.cc.map(r => r.email),
    bcc: plan.bcc.map(r => r.email),
    createdAt: email.date,
  }

  let thread = await findThread(projectId, email.refs)
  let message
  try {
    if (thread) {
      message = await prisma.enquiryMessage.create({ data: { ...data, enquiryId: thread.id } })
      if (plan.direction === 'outbound' && thread.status === 'new') {
        await prisma.enquiry.update({ where: { id: thread.id }, data: { status: 'open' } })
      }
    } else {
      const created = await prisma.$transaction(async tx => {
        const enquiry = await tx.enquiry.create({
          data: {
            projectId,
            submitterName: plan.correspondent.name ?? plan.correspondent.email,
            submitterEmail: plan.correspondent.email,
            subject: email.subject,
            message: body,
            channel: 'copied',
            status: 'open',
            read: true,
            messageId: email.messageId,
            createdAt: email.date,
          },
          select: { id: true, subject: true, submitterEmail: true, status: true },
        })
        return { enquiry, message: await tx.enquiryMessage.create({ data: { ...data, enquiryId: enquiry.id } }) }
      })
      thread = created.enquiry
      message = created.message
    }
  } catch (err) {
    // Another run stored it first.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return
    throw err
  }
  ctx.ingested++
  ctx.pending.push(...(await logEmailEvent(projectId, messageEvent(thread, message))))
}

/**
 * Read and store the selected emails, oldest first. Returns the ones not
 * reached before the deadline, so the caller can leave them for the next run.
 */
async function ingest(ctx: SyncContext, selected: Selected[]): Promise<Selected[]> {
  // The folder currently open, switched as the date order moves between Inbox and Sent.
  const open: { folder: string | null; release: () => void } = { folder: null, release: () => {} }
  try {
    for (let i = 0; i < selected.length; i++) {
      if (Date.now() > ctx.deadline) return selected.slice(i)
      const email = selected[i]
      if (open.folder !== email.folder) {
        open.release()
        open.folder = null
        open.release = () => {}
        const lock = await ctx.client.getMailboxLock(email.folder)
        open.folder = email.folder
        open.release = () => lock.release()
      }
      try {
        const fetched = await ctx.client.fetchOne(
          String(email.uid),
          { uid: true, source: { maxLength: SOURCE_LIMIT } },
          { uid: true }
        )
        if (!fetched || !fetched.source) continue
        const parsed = await simpleParser(fetched.source, { skipImageLinks: true, skipTextToHtml: true })
        const text = parsed.text?.trim() || (parsed.html ? htmlToText(parsed.html) : '')
        // Postgres text can't hold NUL bytes.
        await storeEmail(ctx, email, (text.replace(/\u0000/g, '') || '(no content)').slice(0, BODY_LIMIT))
      } catch (err) {
        // A dropped connection fails every email after it: stop and resume next run.
        if (!ctx.client.usable) throw err
        // One unreadable email must not hold up the rest of the mailbox.
        console.error('Mailbox sync: skipped an email', email.externalId, err)
      }
    }
    return []
  } finally {
    open.release()
  }
}

/**
 * One pass over the folders: read the headers of what's new since the
 * cursor (or inside the first-sync window), store what's wanted, and move
 * the cursors on. `more` means another pass is needed.
 */
async function syncRound(
  ctx: SyncContext,
  folders: Array<{ path: string; sent: boolean }>,
  cursors: MailboxCursors
): Promise<boolean> {
  const since = new Date(Date.now() - MAILBOX_HISTORY_DAYS * DAY_MS)
  const candidates: Candidate[] = []
  const scanned: Array<{ path: string; uidValidity: string; top: number | null; complete: boolean }> = []

  for (const { path, sent } of folders) {
    const lock = await ctx.client.getMailboxLock(path)
    try {
      const box = ctx.client.mailbox
      if (!box) continue
      const uidValidity = String(box.uidValidity)
      const cursor = cursors[path]?.uidValidity === uidValidity ? cursors[path] : null
      let uids: number[]
      if (cursor && box.uidNext && cursor.lastUid + 1 >= box.uidNext) {
        uids = []
      } else if (cursor) {
        // "n:*" always matches the newest message, even when it is older than n.
        const found = await ctx.client.search({ uid: `${cursor.lastUid + 1}:*` }, { uid: true })
        uids = (found || []).filter(uid => uid > cursor.lastUid)
      } else {
        uids = (await ctx.client.search({ since }, { uid: true })) || []
      }
      uids.sort((a, b) => a - b)
      const batch = uids.slice(0, SCAN_CAP)
      const complete = uids.length <= SCAN_CAP
      candidates.push(...(await readEnvelopes(ctx, path, sent, uidValidity, batch)))
      // Everything up to the newest message has been seen once a scan
      // completes; without UIDNEXT and with nothing found, there's no
      // position to record and the next run looks at the window again.
      const reached = Math.max(
        cursor?.lastUid ?? 0,
        batch.length ? batch[batch.length - 1] : 0,
        complete && box.uidNext ? box.uidNext - 1 : 0
      )
      scanned.push({ path, uidValidity, top: reached > 0 || box.uidNext ? reached : null, complete })
    } finally {
      lock.release()
    }
  }

  const remaining = await ingest(ctx, await selectCandidates(ctx, candidates))

  for (const folder of scanned) {
    if (folder.top === null) continue
    // Emails left for the next run keep the cursor behind them. Later ones
    // already stored are met again and skipped by their mailbox position.
    const unread = remaining.filter(email => email.folder === folder.path).map(email => email.uid)
    const lastUid = unread.length ? Math.min(folder.top, Math.min(...unread) - 1) : folder.top
    cursors[folder.path] = { uidValidity: folder.uidValidity, lastUid, version: CURSOR_VERSION }
  }
  await prisma.projectMailbox.updateMany({
    where: { id: ctx.mailbox.id },
    data: { cursors: cursors as unknown as Prisma.InputJsonObject },
  })
  return remaining.length > 0 || scanned.some(folder => !folder.complete)
}

async function syncFolders(client: ImapFlow): Promise<Array<{ path: string; sent: boolean }>> {
  const list = await client.list()
  const sent = findSentFolder(list)
  return [{ path: 'INBOX', sent: false }, ...(sent && sent.toUpperCase() !== 'INBOX' ? [{ path: sent, sent: true }] : [])]
}

async function buildContext(
  client: ImapFlow,
  mailbox: { id: string; projectId: string; email: string; scope: string },
  deadline: number
): Promise<SyncContext> {
  const [team, stakeholders] = await Promise.all([
    projectTeamEmails(mailbox.projectId),
    prisma.stakeholder.findMany({
      where: { projectId: mailbox.projectId, email: { not: null } },
      select: { email: true },
    }),
  ])
  return {
    client,
    mailbox: { ...mailbox, scope: isMailboxScope(mailbox.scope) ? mailbox.scope : 'stakeholders' },
    team,
    stakeholders: new Set(stakeholders.map(s => s.email!.trim().toLowerCase()).filter(Boolean)),
    domain: getSenderDomain() ?? '',
    platformDelivers: inboundEmailEnabled(),
    deadline,
    pending: [],
    ingested: 0,
  }
}

/** Take the mailbox for one run; false when another run holds it. */
async function claim(mailboxId: string): Promise<boolean> {
  const claimed = await prisma.projectMailbox.updateMany({
    where: {
      id: mailboxId,
      OR: [{ syncStartedAt: null }, { syncStartedAt: { lt: new Date(Date.now() - SYNC_CLAIM_TTL_MS) } }],
    },
    data: { syncStartedAt: new Date() },
  })
  return claimed.count > 0
}

function connectionOf(mailbox: { host: string; port: number; username: string; passwordEnc: string }): MailboxConnection {
  let password: string
  try {
    password = openSecret(mailbox.passwordEnc)
  } catch {
    throw new MailboxConfigError('The saved password can no longer be read. Remove this mailbox and connect it again.')
  }
  return { host: mailbox.host, port: mailbox.port, username: mailbox.username, password }
}

export interface MailboxSyncResult {
  /** Emails stored by this run. */
  ingested: number
  /** There is more to read than the time allowed — run again. */
  more: boolean
  /** Engagement entries created, for summariseEmailEngagements. */
  pending: string[]
  /** Another sync of this mailbox was already running. */
  busy?: boolean
  error?: string
}

/** Bring one mailbox up to date, within a time budget. Never throws. */
export async function syncMailbox(mailboxId: string, budgetMs = 45_000): Promise<MailboxSyncResult> {
  const deadline = Date.now() + budgetMs
  if (!(await claim(mailboxId))) return { ingested: 0, more: false, pending: [], busy: true }

  let client: ImapFlow | null = null
  let ctx: SyncContext | null = null
  let more = false
  let error: string | null = null
  try {
    const mailbox = await prisma.projectMailbox.findUnique({ where: { id: mailboxId } })
    if (!mailbox) return { ingested: 0, more: false, pending: [] }
    client = await openMailbox(connectionOf(mailbox))
    ctx = await buildContext(client, mailbox, deadline)
    const folders = await syncFolders(client)
    const cursors = readCursors(mailbox.cursors)
    do {
      more = await syncRound(ctx, folders, cursors)
    } while (more && Date.now() < deadline)
  } catch (err) {
    error = errorMessage(err)
    if (!(err instanceof MailboxConfigError)) console.error('Mailbox sync failed', mailboxId, err)
  } finally {
    await closeMailbox(client)
    await prisma.projectMailbox.updateMany({
      where: { id: mailboxId },
      data: { syncStartedAt: null, lastError: error, ...(error ? {} : { lastSyncAt: new Date() }) },
    })
  }
  return { ingested: ctx?.ingested ?? 0, more: more && !error, pending: ctx?.pending ?? [], ...(error ? { error } : {}) }
}

/**
 * How long a mailbox whose last sync failed is left alone by the automatic
 * (`maxAgeMs`) syncs. A changed password would otherwise mean a failed
 * sign-in every time someone opens a tab, which gets accounts locked.
 */
const FAILURE_BACKOFF_MS = 15 * 60 * 1000

/**
 * Sync a project's mailboxes one after another, sharing a time budget. With
 * `maxAgeMs`, mailboxes synced more recently than that are left alone, and so
 * are mailboxes that failed in the last few minutes.
 */
export async function syncProjectMailboxes(
  projectId: string,
  options: { maxAgeMs?: number; budgetMs?: number } = {}
): Promise<{ ingested: number; more: boolean; pending: string[]; failed: number }> {
  const deadline = Date.now() + (options.budgetMs ?? 45_000)
  const mailboxes = await prisma.projectMailbox.findMany({
    where: {
      projectId,
      ...(options.maxAgeMs
        ? {
            OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(Date.now() - options.maxAgeMs) } }],
            // Every attempt writes the row, so updatedAt is when it last failed.
            NOT: { lastError: { not: null }, updatedAt: { gt: new Date(Date.now() - FAILURE_BACKOFF_MS) } },
          }
        : {}),
    },
    orderBy: { lastSyncAt: { sort: 'asc', nulls: 'first' } },
    select: { id: true },
  })
  const total = { ingested: 0, more: false, pending: [] as string[], failed: 0 }
  for (const mailbox of mailboxes) {
    const left = deadline - Date.now()
    if (left < 5_000) {
      total.more = true
      break
    }
    const result = await syncMailbox(mailbox.id, left)
    total.ingested += result.ingested
    total.more ||= result.more
    total.pending.push(...result.pending)
    if (result.error) total.failed++
  }
  return total
}

/**
 * Have the next sync look back over the project's mailboxes from the start of
 * their history window — after several people join the register at once.
 * Emails already logged are recognised by their position and left alone.
 */
export async function rescanProjectMailboxes(projectId: string): Promise<void> {
  await prisma.projectMailbox.updateMany({ where: { projectId }, data: { cursors: Prisma.DbNull } })
}

/**
 * Find a person's past correspondence in the project's mailboxes and log it
 * — run when a stakeholder is added or their address changes, since the
 * regular sync only keeps emails with people already in the register.
 * Never throws.
 */
export async function backfillAddressFromMailboxes(
  projectId: string,
  address: string | null | undefined,
  budgetMs = 40_000
): Promise<{ ingested: number; pending: string[] }> {
  const email = address?.trim().toLowerCase()
  const total = { ingested: 0, pending: [] as string[] }
  if (!email || !email.includes('@')) return total
  const deadline = Date.now() + budgetMs
  const since = new Date(Date.now() - MAILBOX_HISTORY_DAYS * DAY_MS)
  const mailboxes = await prisma.projectMailbox.findMany({ where: { projectId } })

  for (const mailbox of mailboxes) {
    if (Date.now() > deadline - 5_000 || !(await claim(mailbox.id))) continue
    let client: ImapFlow | null = null
    try {
      client = await openMailbox(connectionOf(mailbox))
      const ctx = await buildContext(client, mailbox, deadline)
      const candidates: Candidate[] = []
      for (const { path, sent } of await syncFolders(client)) {
        const lock = await client.getMailboxLock(path)
        try {
          if (!client.mailbox) continue
          const found = await client.search(
            { since, or: [{ from: email }, { to: email }, { cc: email }, { bcc: email }] },
            { uid: true }
          )
          const uids = (found || []).sort((a, b) => a - b).slice(-ADDRESS_HISTORY_CAP)
          candidates.push(...(await readEnvelopes(ctx, path, sent, String(client.mailbox.uidValidity), uids)))
        } finally {
          lock.release()
        }
      }
      await ingest(ctx, await selectCandidates(ctx, candidates))
      total.ingested += ctx.ingested
      total.pending.push(...ctx.pending)
    } catch (err) {
      if (!(err instanceof MailboxConfigError)) console.error('Mailbox history search failed', mailbox.id, err)
    } finally {
      await closeMailbox(client)
      await prisma.projectMailbox.updateMany({ where: { id: mailbox.id }, data: { syncStartedAt: null } })
    }
  }
  return total
}
