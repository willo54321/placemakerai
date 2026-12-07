import { describe, it, expect } from 'vitest'
import {
  CURSOR_VERSION, attachmentsFromStructure, describeMailboxError, emailDate, findSentFolder, isPrivateAddress, isValidMailHost,
  mailboxRow, mailProviderFromMx, parseHeaderBlock, planMailboxEmail, readCursors, scopeForEmail, toSequenceSet,
  type MailboxEmailMeta,
} from './mailbox-rules'

describe('isValidMailHost', () => {
  it('accepts public mail server names', () => {
    expect(isValidMailHost('imap.hostinger.com')).toBe(true)
    expect(isValidMailHost(' IMAP.Gmail.com ')).toBe(true)
    expect(isValidMailHost('mail.example.co.uk')).toBe(true)
  })
  it('rejects IPs, bare names and internal suffixes', () => {
    for (const host of ['127.0.0.1', '10.0.0.5', '::1', 'localhost', 'db', 'mail.internal', 'box.local', 'a..com', 'imap.example.com:993', 'imap.example.com/x', '']) {
      expect(isValidMailHost(host), host).toBe(false)
    }
  })
})

describe('isPrivateAddress', () => {
  it('flags loopback, private and link-local addresses', () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '::ffff:127.0.0.1', 'not-an-ip']) {
      expect(isPrivateAddress(address), address).toBe(true)
    }
  })
  it('allows public addresses', () => {
    for (const address of ['8.8.8.8', '172.32.0.1', '2a00:1450:4009:81f::200e', '::ffff:8.8.8.8']) {
      expect(isPrivateAddress(address), address).toBe(false)
    }
  })
})

describe('parseHeaderBlock', () => {
  it('lower-cases names and unfolds continuation lines', () => {
    const block = 'References: <a@x.com>\r\n <b@x.com>\r\nIn-Reply-To: <b@x.com>\r\nAuto-Submitted: auto-replied\r\n\r\n'
    expect(parseHeaderBlock(Buffer.from(block))).toEqual({
      references: '<a@x.com> <b@x.com>',
      'in-reply-to': '<b@x.com>',
      'auto-submitted': 'auto-replied',
    })
    expect(parseHeaderBlock(null)).toEqual({})
  })
})

describe('toSequenceSet', () => {
  it('collapses runs', () => {
    expect(toSequenceSet([1, 2, 3, 7, 9, 10])).toBe('1:3,7,9:10')
    expect(toSequenceSet([10, 9, 9, 3])).toBe('3,9:10')
    expect(toSequenceSet([])).toBe('')
  })
})

describe('attachmentsFromStructure', () => {
  it('lists attached files and ignores inline images and body parts', () => {
    const structure = {
      type: 'multipart/mixed',
      childNodes: [
        { type: 'multipart/alternative', childNodes: [{ type: 'text/plain' }, { type: 'text/html' }] },
        { type: 'image/png', disposition: 'inline', parameters: { name: 'logo.png' }, size: 900 },
        { type: 'application/pdf', disposition: 'attachment', dispositionParameters: { filename: 'Plan.pdf' }, size: 52000 },
        { type: 'text/csv', parameters: { name: 'list.csv' } },
      ],
    }
    expect(attachmentsFromStructure(structure)).toEqual([
      { name: 'Plan.pdf', size: 52000, mime: 'application/pdf' },
      { name: 'list.csv', size: null, mime: 'text/csv' },
    ])
    expect(attachmentsFromStructure(null)).toEqual([])
  })
})

describe('planMailboxEmail', () => {
  const team = new Set(['team@agency.com', 'colleague@agency.com'])
  const box = (email: string, name: string | null = null) => ({ name, email })
  const meta = (over: Partial<MailboxEmailMeta>): MailboxEmailMeta => ({
    from: box('cllr@council.gov.uk', 'Cllr Reed'), to: [box('team@agency.com')], cc: [], bcc: [], headers: {}, sent: false, ...over,
  })
  const plan = (m: MailboxEmailMeta, over: Partial<Parameters<typeof planMailboxEmail>[0]> = {}) =>
    planMailboxEmail({
      meta: m, team, domain: 'placemakerai.io', platformDelivers: true, scope: 'all',
      stakeholders: new Set(), threaded: false, self: 'team@agency.com', ...over,
    })

  it('logs mail received from outside as inbound from its sender', () => {
    const result = plan(meta({ cc: [box('officer@council.gov.uk'), box('colleague@agency.com')] }))
    expect(result).toMatchObject({
      direction: 'inbound',
      correspondent: { email: 'cllr@council.gov.uk' },
      to: [],
      cc: [{ email: 'officer@council.gov.uk' }],
    })
  })

  it('logs sent mail as outbound to its first outside recipient', () => {
    const result = plan(meta({
      sent: true,
      from: box('team@agency.com'),
      to: [box('colleague@agency.com'), box('cllr@council.gov.uk')],
      cc: [box('officer@council.gov.uk'), box('cllr@council.gov.uk')],
      bcc: [box('mp@parliament.uk')],
    }))
    expect(result).toMatchObject({
      direction: 'outbound',
      sender: { email: 'team@agency.com' },
      correspondent: { email: 'cllr@council.gov.uk' },
      to: [{ email: 'cllr@council.gov.uk' }],
      cc: [{ email: 'officer@council.gov.uk' }],
      bcc: [{ email: 'mp@parliament.uk' }],
    })
  })

  it('treats a team member\'s email in the inbox as the team\'s side', () => {
    const result = plan(meta({ from: box('colleague@agency.com'), to: [box('cllr@council.gov.uk')], cc: [box('team@agency.com')] }))
    expect(result).toMatchObject({ direction: 'outbound', correspondent: { email: 'cllr@council.gov.uk' } })
  })

  it('keeps mail between team members only when the mailbox logs every email', () => {
    // A colleague writing to the project inbox with nobody else on it.
    expect(plan(meta({ from: box('colleague@agency.com', 'Sam') }))).toMatchObject({
      direction: 'inbound',
      sender: { email: 'colleague@agency.com' },
      correspondent: { email: 'colleague@agency.com', name: 'Sam' },
      to: [],
      cc: [],
      bcc: [],
    })
    // The inbox writing back to that colleague, from its Sent folder.
    expect(plan(meta({ sent: true, from: box('team@agency.com'), to: [box('colleague@agency.com')] }))).toMatchObject({
      direction: 'outbound',
      sender: { email: 'team@agency.com' },
      correspondent: { email: 'colleague@agency.com' },
    })
  })

  it('never logs mail between team members only under the stakeholders scope', () => {
    expect(plan(meta({ from: box('colleague@agency.com') }), { scope: 'stakeholders' })).toEqual({ skip: 'internal' })
    expect(plan(meta({ sent: true, from: box('team@agency.com'), to: [box('colleague@agency.com')] }), { scope: 'stakeholders' }))
      .toEqual({ skip: 'internal' })
  })

  it('never logs mail the mailbox only sent itself', () => {
    expect(plan(meta({ from: box('team@agency.com') }))).toEqual({ skip: 'internal' })
    expect(plan(meta({ from: box('team@agency.com') }), { self: 'Team@Agency.com' })).toEqual({ skip: 'internal' })
    expect(plan(meta({ sent: true, from: box('team@agency.com'), to: [box('team@agency.com')] }))).toEqual({ skip: 'internal' })
  })

  it('skips automated mail and newsletters, but not discussion lists', () => {
    expect(plan(meta({ headers: { 'auto-submitted': 'auto-replied' } }))).toEqual({ skip: 'automated' })
    expect(plan(meta({ headers: { precedence: 'bulk' } }))).toEqual({ skip: 'automated' })
    expect(plan(meta({ headers: { 'list-unsubscribe': '<https://news.example.com/u>' } }))).toEqual({ skip: 'automated' })
    expect(plan(meta({ headers: { 'list-unsubscribe': '<mailto:leave@groups.example.com>', precedence: 'list' } })))
      .toMatchObject({ direction: 'inbound' })
  })

  it('leaves mail that also went to a project address to the platform route', () => {
    const copied = meta({ sent: true, from: box('team@agency.com'), to: [box('cllr@council.gov.uk')], cc: [box('elm-park@placemakerai.io')] })
    expect(plan(copied)).toEqual({ skip: 'platform' })
    // Without inbound email on the platform, the mailbox is the only route.
    expect(plan(copied, { platformDelivers: false })).toMatchObject({ direction: 'outbound', cc: [] })
    // A BCC'd project address isn't visible here, so it can't be deferred to — Message-ID dedup covers it.
    expect(plan(meta({ sent: true, from: box('team@agency.com'), to: [box('cllr@council.gov.uk')], bcc: [box('elm-park@placemakerai.io')] })))
      .toMatchObject({ direction: 'outbound', bcc: [] })
  })

  it('skips mail sent from the platform itself', () => {
    expect(plan(meta({ from: box('elm-park@placemakerai.io') }), { platformDelivers: false })).toEqual({ skip: 'platform' })
  })

  it('keeps only stakeholder correspondence under the stakeholders scope', () => {
    const stakeholders = new Set(['officer@council.gov.uk'])
    expect(plan(meta({}), { scope: 'stakeholders', stakeholders })).toEqual({ skip: 'not-stakeholder' })
    expect(plan(meta({ cc: [box('officer@council.gov.uk')] }), { scope: 'stakeholders', stakeholders }))
      .toMatchObject({ direction: 'inbound' })
    expect(plan(meta({ from: box('officer@council.gov.uk') }), { scope: 'stakeholders', stakeholders }))
      .toMatchObject({ direction: 'inbound' })
    // A reply in a thread that is already held stays with it.
    expect(plan(meta({}), { scope: 'stakeholders', stakeholders, threaded: true })).toMatchObject({ direction: 'inbound' })
  })

  it('needs a sender', () => {
    expect(plan(meta({ from: null }))).toEqual({ skip: 'no-sender' })
    expect(plan(meta({ from: box('undisclosed') }))).toEqual({ skip: 'no-sender' })
  })
})

describe('readCursors', () => {
  it('keeps well-formed cursors only', () => {
    const version = CURSOR_VERSION
    expect(readCursors({ INBOX: { uidValidity: '12', lastUid: 40, version }, Sent: { uidValidity: 12, lastUid: 4, version }, Junk: null }))
      .toEqual({ INBOX: { uidValidity: '12', lastUid: 40, version } })
    expect(readCursors(null)).toEqual({})
    expect(readCursors([1, 2])).toEqual({})
  })

  it('drops cursors written under older rules, so the mailbox is read again', () => {
    expect(readCursors({ INBOX: { uidValidity: '12', lastUid: 40 } })).toEqual({})
    expect(readCursors({ INBOX: { uidValidity: '12', lastUid: 40, version: CURSOR_VERSION - 1 } })).toEqual({})
  })
})

describe('findSentFolder', () => {
  it('prefers the special-use flag, then the usual names', () => {
    expect(findSentFolder([{ path: 'INBOX' }, { path: 'INBOX.Sent', name: 'Sent' }, { path: '[Gmail]/Sent Mail', name: 'Sent Mail', specialUse: '\\Sent' }]))
      .toBe('[Gmail]/Sent Mail')
    expect(findSentFolder([{ path: 'INBOX' }, { path: 'INBOX.Sent', name: 'Sent' }])).toBe('INBOX.Sent')
    expect(findSentFolder([{ path: 'INBOX' }, { path: 'Sent Items' }])).toBe('Sent Items')
    expect(findSentFolder([{ path: 'INBOX' }, { path: 'Drafts' }])).toBeNull()
  })
})

describe('describeMailboxError', () => {
  it('explains failures without leaking server detail', () => {
    expect(describeMailboxError({ authenticationFailed: true })).toMatch(/Sign-in failed/)
    expect(describeMailboxError({ code: 'ENOTFOUND' })).toMatch(/couldn't be found/)
    expect(describeMailboxError({ code: 'ETIMEDOUT' })).toMatch(/couldn't be reached/)
    // imapflow's own code when the server never answers.
    expect(describeMailboxError({ code: 'CONNECT_TIMEOUT', message: 'Failed to establish connection in required time' })).toMatch(/couldn't be reached/)
    expect(describeMailboxError(new Error('self-signed certificate'))).toMatch(/certificate/)
    expect(describeMailboxError(new Error('10.0.0.3 said something odd'))).toBe("The mailbox couldn't be read.")
  })
})

describe('mailboxRow', () => {
  const base = {
    id: 'm1', email: 'team@agency.com', host: 'imap.hostinger.com', scope: 'all', passwordEnc: 'v1.x.y.z',
    lastSyncAt: null, lastError: null, createdAt: new Date(), syncStartedAt: null,
  }
  it('never carries the password and reports a live sync claim', () => {
    const row = mailboxRow({ ...base, syncStartedAt: new Date() })
    expect(row).not.toHaveProperty('passwordEnc')
    expect(row.syncing).toBe(true)
    expect(mailboxRow({ ...base, syncStartedAt: new Date(Date.now() - 10 * 60 * 1000) }).syncing).toBe(false)
    expect(mailboxRow({ ...base, scope: 'weird' }).scope).toBe('stakeholders')
  })
  it('names who connected it', () => {
    expect(mailboxRow({ ...base, connectedBy: { name: 'Sam Patel', email: 'sam@agency.com' } }).connectedBy).toBe('Sam Patel')
    expect(mailboxRow({ ...base, connectedBy: { name: null, email: 'sam@agency.com' } }).connectedBy).toBe('sam@agency.com')
    expect(mailboxRow(base).connectedBy).toBeNull()
  })
})

describe('mailProviderFromMx', () => {
  const mx = (...exchanges: string[]) => exchanges.map((exchange, i) => ({ exchange, priority: (i + 1) * 5 }))
  it('recognises Hostinger, Google and Microsoft mail servers', () => {
    expect(mailProviderFromMx(mx('mx1.hostinger.com', 'mx2.hostinger.com'))).toBe('hostinger')
    expect(mailProviderFromMx(mx('aspmx.l.google.com', 'alt1.aspmx.l.google.com'))).toBe('google')
    expect(mailProviderFromMx(mx('smtp.google.com'))).toBe('google')
    expect(mailProviderFromMx(mx('ASPMX2.GOOGLEMAIL.COM.'))).toBe('google')
    expect(mailProviderFromMx(mx('agency-co-uk.mail.protection.outlook.com'))).toBe('microsoft')
    expect(mailProviderFromMx(mx('outlook-com.olc.protection.outlook.com'))).toBe('microsoft')
    expect(mailProviderFromMx(mx('agency-co-uk.o-v1.mx.microsoft'))).toBe('microsoft')
  })
  it('does not guess', () => {
    expect(mailProviderFromMx([])).toBe('unknown')
    expect(mailProviderFromMx(mx('mx1.titan.email', 'inbound-smtp.eu-west-1.amazonaws.com'))).toBe('unknown')
    // A lookalike domain is not the provider.
    expect(mailProviderFromMx(mx('mx.nothostinger.com', 'hostinger.com.evil.example'))).toBe('unknown')
  })
  it('goes by the most preferred server it recognises', () => {
    expect(mailProviderFromMx([
      { exchange: 'aspmx.l.google.com', priority: 20 },
      { exchange: 'mx1.hostinger.com', priority: 5 },
    ])).toBe('hostinger')
  })
})

describe('emailDate', () => {
  const now = Date.UTC(2026, 11, 4, 12)
  const at = (iso: string) => new Date(iso)
  it('uses the Date header when it is sane', () => {
    expect(emailDate(at('2026-11-20T09:00:00Z'), at('2026-11-20T09:00:05Z'), now)).toEqual(at('2026-11-20T09:00:00Z'))
    // A mailbox moved between providers: every email "arrived" on the day of the move.
    expect(emailDate(at('2026-03-02T10:00:00Z'), at('2026-11-30T00:00:00Z'), now)).toEqual(at('2026-03-02T10:00:00Z'))
  })
  it('falls back to the arrival time for a wrong or missing header', () => {
    expect(emailDate(at('2031-01-01T00:00:00Z'), at('2026-11-20T09:00:05Z'), now)).toEqual(at('2026-11-20T09:00:05Z'))
    expect(emailDate(at('1970-01-01T00:00:00Z'), at('2026-11-20T09:00:05Z'), now)).toEqual(at('2026-11-20T09:00:05Z'))
    expect(emailDate(null, at('2026-11-20T09:00:05Z'), now)).toEqual(at('2026-11-20T09:00:05Z'))
  })
  it('never dates an email in the future', () => {
    expect(emailDate(null, null, now)).toEqual(new Date(now))
    expect(emailDate(at('2026-12-05T00:00:00Z'), at('2026-12-06T00:00:00Z'), now)).toEqual(new Date(now))
  })
})

describe('scopeForEmail', () => {
  const now = Date.UTC(2026, 11, 4, 12)
  const daysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000)
  it('keeps every email from the last three months of an every-email mailbox', () => {
    expect(scopeForEmail('all', daysAgo(0), now)).toBe('all')
    expect(scopeForEmail('all', daysAgo(89), now)).toBe('all')
    // The server's clock running ahead of ours.
    expect(scopeForEmail('all', daysAgo(-1), now)).toBe('all')
  })
  it('keeps only stakeholder emails further back', () => {
    expect(scopeForEmail('all', daysAgo(91), now)).toBe('stakeholders')
    expect(scopeForEmail('all', daysAgo(364), now)).toBe('stakeholders')
  })
  it('leaves a stakeholder-only mailbox as it is', () => {
    expect(scopeForEmail('stakeholders', daysAgo(1), now)).toBe('stakeholders')
    expect(scopeForEmail('stakeholders', daysAgo(200), now)).toBe('stakeholders')
  })
  it('means an old email is kept only when someone in the register is on it', () => {
    const email = {
      meta: { from: { name: null, email: 'resident@example.org' }, to: [{ name: null, email: 'info@project.org' }], cc: [], bcc: [], headers: {}, sent: false },
      team: new Set(['info@project.org']),
      domain: 'placemakerai.io',
      platformDelivers: true,
      threaded: false,
    }
    const plan = (days: number, stakeholders: string[] = []) =>
      planMailboxEmail({ ...email, scope: scopeForEmail('all', daysAgo(days), now), stakeholders: new Set(stakeholders) })
    expect(plan(10)).toMatchObject({ direction: 'inbound' })
    expect(plan(120)).toEqual({ skip: 'not-stakeholder' })
    expect(plan(120, ['resident@example.org'])).toMatchObject({ direction: 'inbound' })
  })
})
